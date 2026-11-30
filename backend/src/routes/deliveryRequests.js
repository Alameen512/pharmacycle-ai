
const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const HttpError = require('../utils/httpError');
const validate = require('../middleware/validate');
const { requirePharmacy, requireVerified } = require('../middleware/auth');
const { computeStatus } = require('../utils/status');
const { pagination, num } = require('../utils/serialize');
const { lockItem, listedOpen } = require('../lib/stock');
const { pushAlert, safely } = require('../lib/alerts');

const router = express.Router();

router.use(requirePharmacy);

const STATUSES = ['PENDING', 'ACCEPTED', 'REJECTED', 'COMPLETED', 'CANCELLED'];

const blank = (value) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const listQuery = z.object({
  status: z.preprocess(blank, z.enum(STATUSES).optional()),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

const include = {
  inventoryItem: {
    include: {
      medicine: true,
    },
  },
};

router.get('/', validate(listQuery, 'query'), async (req, res) => {
  const { status, page, pageSize } = req.query;
  const pharmacyId = req.auth.pharmacyId;

  const where = {
    pharmacyId,
    ...(status ? { status } : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.deliveryRequest.count({ where }),
    prisma.deliveryRequest.findMany({
      where,
      include,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  const requests = rows.map((request) => {
    const item = request.inventoryItem;

    return {
      id: request.id,
      status: request.status,
      customerName: request.customerName,
      customerPhone: request.customerPhone,
      customerEmail: request.customerEmail,
      deliveryAddress: request.deliveryAddress,
      quantity: request.quantity,
      unitPrice: num(request.unitPrice),
      total:
        Math.round(Number(request.unitPrice) * request.quantity * 100) / 100,
      createdAt: request.createdAt,
      updatedAt: request.updatedAt,
      medicine: {
        name: item.medicine.name,
        strength: item.medicine.strength,
        dosageForm: item.medicine.dosageForm,
      },
      batchNumber: item.batchNumber,
      expiryDate: item.expiryDate,
    };
  });

  res.json({
    requests,
    pagination: pagination(page, pageSize, total),
  });
});

router.get('/summary', async (req, res) => {
  const groups = await prisma.deliveryRequest.groupBy({
    by: ['status'],
    where: { pharmacyId: req.auth.pharmacyId },
    _count: { _all: true },
  });

  const counts = Object.fromEntries(STATUSES.map((status) => [status, 0]));

  groups.forEach((group) => {
    counts[group.status] = group._count._all;
  });

  res.json({
    ...counts,
    total: Object.values(counts).reduce((sum, value) => sum + value, 0),
  });
});

const ACTIONS = {
  accept: {
    from: ['PENDING'],
    to: 'ACCEPTED',
  },
  reject: {
    from: ['PENDING', 'ACCEPTED'],
    to: 'REJECTED',
  },
  complete: {
    from: ['ACCEPTED'],
    to: 'COMPLETED',
  },
};

const noteSchema = z.object({
  note: z.preprocess(blank, z.string().trim().max(300).optional()),
});

async function run(req, res, actionName) {
  const action = ACTIONS[actionName];
  const pharmacyId = req.auth.pharmacyId;

  const pre = await prisma.deliveryRequest.findFirst({
    where: {
      id: req.params.id,
      pharmacyId,
    },
    select: {
      id: true,
      inventoryItemId: true,
    },
  });

  if (!pre) {
    throw new HttpError(404, 'Delivery request not found.', 'NOT_FOUND');
  }

  if (['accept', 'complete'].includes(actionName)) {
    requireVerified(req, res, () => {});
  }

  const result = await prisma.$transaction(
    async (tx) => {
      await lockItem(tx, pre.inventoryItemId);

      const request = await tx.deliveryRequest.findFirst({
        where: {
          id: pre.id,
          pharmacyId,
        },
      });

      if (!request) {
        throw new HttpError(404, 'Delivery request not found.', 'NOT_FOUND');
      }

      if (!action.from.includes(request.status)) {
        throw new HttpError(
          409,
          `This request is already ${request.status.toLowerCase()}.`,
          'BAD_STATE'
        );
      }

      const item = await tx.inventoryItem.findUnique({
        where: { id: request.inventoryItemId },
        include: { medicine: true },
      });

      if (!item || item.deletedAt) {
        throw new HttpError(409, 'This inventory item is no longer available.', 'NOT_AVAILABLE');
      }

      const now = new Date();
      let itemUpdate = null;

      if (actionName === 'accept') {
        const liveStatus = computeStatus(item);

        if (['EXPIRED', 'OUT_OF_STOCK'].includes(liveStatus)) {
          throw new HttpError(
            409,
            'This medicine is expired or out of stock.',
            'NOT_ELIGIBLE'
          );
        }

        const openListings = await listedOpen(tx, item.id);

        const acceptedDeliveries = await tx.deliveryRequest.aggregate({
          where: {
            inventoryItemId: item.id,
            status: 'ACCEPTED',
          },
          _sum: { quantity: true },
        });

        const deliveryReserved = acceptedDeliveries._sum.quantity || 0;
        const freeForDelivery =
          item.quantity - openListings - deliveryReserved;

        if (request.quantity > freeForDelivery) {
          throw new HttpError(
            409,
            `Only ${Math.max(0, freeForDelivery)} unit(s) are available for delivery requests.`,
            'INSUFFICIENT_STOCK'
          );
        }

        itemUpdate = {
          reservedQty: { increment: request.quantity },
        };
      }

      if (actionName === 'complete') {
        if (computeStatus(item) === 'EXPIRED') {
          throw new HttpError(
            409,
            'This medicine has expired. Reject the request instead.',
            'EXPIRED'
          );
        }

        if (
          item.quantity < request.quantity ||
          item.reservedQty < request.quantity
        ) {
          throw new HttpError(
            409,
            'The reserved stock is no longer available.',
            'INSUFFICIENT_STOCK'
          );
        }

        const newQuantity = item.quantity - request.quantity;

        itemUpdate = {
          quantity: newQuantity,
          reservedQty: { decrement: request.quantity },
          status: computeStatus({
            quantity: newQuantity,
            expiryDate: item.expiryDate,
          }),
        };
      }

      if (actionName === 'reject' && request.status === 'ACCEPTED') {
        if (item.reservedQty < request.quantity) {
          throw new HttpError(
            409,
            'Unable to release the reservation safely. Please review this inventory item.',
            'RESERVATION_ERROR'
          );
        }

        itemUpdate = {
          reservedQty: { decrement: request.quantity },
        };
      }

      if (itemUpdate) {
        await tx.inventoryItem.update({
          where: { id: item.id },
          data: itemUpdate,
        });
      }

      // Record customer sales only when delivery is completed.
      // This shares the transaction with stock deduction, so neither
      // operation can succeed without the other.
      if (actionName === 'complete') {
        await tx.salesRecord.create({
          data: {
            pharmacyId: request.pharmacyId,
            medicineId: item.medicineId,
            quantitySold: request.quantity,
            unitPrice: request.unitPrice,
            date: now,
          },
        });
      }

      const updated = await tx.deliveryRequest.update({
        where: { id: request.id },
        data: { status: action.to },
      });

      return {
        updated,
        medicine: `${item.medicine.name} ${item.medicine.strength}`,
      };
    },
    { timeout: 15000, maxWait: 10000 }
  );

  const messages = {
    accept: `Your delivery request for ${result.medicine} has been accepted. The stock is reserved.`,
    reject: `Your delivery request for ${result.medicine} has been rejected.`,
    complete: `The delivery of ${result.medicine} has been marked as completed.`,
  };

  await safely('delivery-request-update', () =>
    pushAlert({
      pharmacyId,
      type: 'DELIVERY_REQUEST',
      severity: 'INFO',
      message: messages[actionName],
      link: '/delivery-requests',
      dedupeKey: `DELIVERY:${pre.id}:${action.to}`,
    })
  );

  res.json({
    id: result.updated.id,
    status: result.updated.status,
  });
}

for (const action of Object.keys(ACTIONS)) {
  router.post('/:id/' + action, validate(noteSchema), (req, res) =>
    run(req, res, action)
  );
}

module.exports = router;
