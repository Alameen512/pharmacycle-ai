
const express = require('express');
const prisma = require('../lib/prisma');
const { requirePharmacy } = require('../middleware/auth');

const router = express.Router();
router.use(requirePharmacy);

const DAYS = 90;
const STATUSES = [
  'PENDING',
  'ACCEPTED',
  'REJECTED',
  'COMPLETED',
  'CANCELLED',
];

function lagosDateKey(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function money(value) {
  return Math.round(value) / 100;
}

function amountInKobo(unitPrice, quantity) {
  if (unitPrice === null || unitPrice === undefined) return null;

  return Math.round(Number(unitPrice) * 100) * quantity;
}

function addSalesPeriod(map, key, record) {
  const current = map.get(key) || {
    unitsSold: 0,
    pricedUnitsSold: 0,
    unpricedUnitsSold: 0,
    revenueKobo: 0,
    pricedRecordCount: 0,
    unpricedRecordCount: 0,
  };

  current.unitsSold += record.quantitySold;

  if (record.unitPrice === null) {
    current.unpricedUnitsSold += record.quantitySold;
    current.unpricedRecordCount += 1;
  } else {
    current.pricedUnitsSold += record.quantitySold;
    current.pricedRecordCount += 1;
    current.revenueKobo += amountInKobo(
      record.unitPrice,
      record.quantitySold
    );
  }

  map.set(key, current);
}

function formatSalesPeriods(map, keyName) {
  return Array.from(map, ([key, value]) => ({
    [keyName]: key,
    unitsSold: value.unitsSold,
    pricedUnitsSold: value.pricedUnitsSold,
    unpricedUnitsSold: value.unpricedUnitsSold,
    revenue: money(value.revenueKobo),
    pricedRecordCount: value.pricedRecordCount,
    unpricedRecordCount: value.unpricedRecordCount,
  })).sort((a, b) =>
    a[keyName].localeCompare(b[keyName])
  );
}

function fold(groups) {
  return Object.fromEntries(
    STATUSES.map((status) => [
      status,
      groups.find((item) => item.status === status)?._count._all || 0,
    ])
  );
}

function summarizeTransfers(rows) {
  let units = 0;
  let revenueKobo = 0;

  for (const row of rows) {
    units += row.quantity;
    revenueKobo += amountInKobo(row.unitPrice, row.quantity);
  }

  return {
    recordCount: rows.length,
    units,
    revenue: money(revenueKobo),
  };
}

router.get('/summary', async (req, res) => {
  const pharmacyId = req.auth.pharmacyId;
  const to = new Date();
  const from = new Date(to.getTime() - DAYS * 86400000);

  const dateRange = {
    gte: from,
    lte: to,
  };

  const [
    items,
    incoming,
    outgoing,
    salesRecords,
    incomingTransferSales,
    outgoingProcurement,
    partners,
  ] = await Promise.all([
    prisma.inventoryItem.findMany({
      where: { pharmacyId, deletedAt: null },
      select: {
        quantity: true,
        status: true,
        medicine: { select: { category: true } },
      },
    }),

    prisma.transferRequest.groupBy({
      by: ['status'],
      where: { listing: { pharmacyId } },
      _count: { _all: true },
    }),

    prisma.transferRequest.groupBy({
      by: ['status'],
      where: { requestingPharmacyId: pharmacyId },
      _count: { _all: true },
    }),

    prisma.salesRecord.findMany({
      where: {
        pharmacyId,
        date: dateRange,
      },
      select: {
        date: true,
        quantitySold: true,
        unitPrice: true,
        medicineId: true,
        medicine: {
          select: {
            name: true,
            strength: true,
            dosageForm: true,
            category: true,
          },
        },
      },
      orderBy: { date: 'asc' },
    }),

    // Completed transfers where this pharmacy supplied the stock.
    prisma.transferRequest.findMany({
      where: {
        status: 'COMPLETED',
        completedAt: dateRange,
        listing: { pharmacyId },
      },
      select: {
        quantity: true,
        unitPrice: true,
      },
    }),

    // Completed transfers where this pharmacy purchased the stock.
    prisma.transferRequest.findMany({
      where: {
        status: 'COMPLETED',
        completedAt: dateRange,
        requestingPharmacyId: pharmacyId,
      },
      select: {
        quantity: true,
        unitPrice: true,
      },
    }),

    prisma.pharmacy.count({
      where: {
        verificationStatus: 'VERIFIED',
        id: { not: pharmacyId },
      },
    }),
  ]);

  const categories = {};
  let unitsOnHand = 0;
  let atRiskUnits = 0;

  for (const item of items) {
    const category = (categories[item.medicine.category] ||= {
      category: item.medicine.category,
      records: 0,
      units: 0,
    });

    category.records += 1;
    category.units += item.quantity;

    if (!['EXPIRED', 'OUT_OF_STOCK'].includes(item.status)) {
      unitsOnHand += item.quantity;
    }

    if (['NEAR_EXPIRY', 'EXPIRED'].includes(item.status)) {
      atRiskUnits += item.quantity;
    }
  }

  const incomingByStatus = fold(incoming);
  const outgoingByStatus = fold(outgoing);

  let unitsSold = 0;
  let pricedUnitsSold = 0;
  let unpricedUnitsSold = 0;
  let revenueKobo = 0;
  let pricedRecordCount = 0;
  let unpricedRecordCount = 0;

  const dailySales = new Map();
  const monthlySales = new Map();
  const medicineSales = new Map();

  for (const record of salesRecords) {
    const date = lagosDateKey(record.date);
    const month = date.slice(0, 7);

    unitsSold += record.quantitySold;

    addSalesPeriod(dailySales, date, record);
    addSalesPeriod(monthlySales, month, record);

    const medicine = medicineSales.get(record.medicineId) || {
      medicineId: record.medicineId,
      name: record.medicine.name,
      strength: record.medicine.strength,
      dosageForm: record.medicine.dosageForm,
      category: record.medicine.category,
      recordCount: 0,
      unitsSold: 0,
      pricedUnitsSold: 0,
      unpricedUnitsSold: 0,
      pricedRecordCount: 0,
      unpricedRecordCount: 0,
      revenueKobo: 0,
    };

    medicine.recordCount += 1;
    medicine.unitsSold += record.quantitySold;

    if (record.unitPrice === null) {
      medicine.unpricedUnitsSold += record.quantitySold;
      medicine.unpricedRecordCount += 1;
    } else {
      const lineTotal = amountInKobo(
        record.unitPrice,
        record.quantitySold
      );

      medicine.pricedUnitsSold += record.quantitySold;
      medicine.pricedRecordCount += 1;
      medicine.revenueKobo += lineTotal;
    }

    medicineSales.set(record.medicineId, medicine);

    if (record.unitPrice === null) {
      unpricedUnitsSold += record.quantitySold;
      unpricedRecordCount += 1;
    } else {
      pricedUnitsSold += record.quantitySold;
      pricedRecordCount += 1;
      revenueKobo += amountInKobo(
        record.unitPrice,
        record.quantitySold
      );
    }
  }

  const transferSales = summarizeTransfers(incomingTransferSales);
  const procurement = summarizeTransfers(outgoingProcurement);

  res.json({
    window: {
      days: DAYS,
      from,
      to,
    },

    categories: Object.values(categories).sort(
      (a, b) => b.units - a.units
    ),

    transfers: {
      incoming: incomingByStatus,
      outgoing: outgoingByStatus,
      completed:
        incomingByStatus.COMPLETED + outgoingByStatus.COMPLETED,
    },

    atRiskUnits,
    partners,

    sales: {
      recordCount: salesRecords.length,
      unitsSold,
      pricedUnitsSold,
      unpricedUnitsSold,
      pricedRecordCount,
      unpricedRecordCount,
      revenue: money(revenueKobo),
      revenueComplete: unpricedRecordCount === 0,
      unitsOnHand,

      salesToStockRatio:
        unitsOnHand > 0 && salesRecords.length > 0
          ? Math.round((unitsSold / unitsOnHand) * 100) / 100
          : null,

      daily: formatSalesPeriods(dailySales, 'date'),
      monthly: formatSalesPeriods(monthlySales, 'month'),

      byMedicine: Array.from(medicineSales.values())
        .map((medicine) => ({
          medicineId: medicine.medicineId,
          name: medicine.name,
          strength: medicine.strength,
          dosageForm: medicine.dosageForm,
          category: medicine.category,
          recordCount: medicine.recordCount,
          unitsSold: medicine.unitsSold,
          pricedUnitsSold: medicine.pricedUnitsSold,
          unpricedUnitsSold: medicine.unpricedUnitsSold,
          pricedRecordCount: medicine.pricedRecordCount,
          unpricedRecordCount: medicine.unpricedRecordCount,
          revenue: money(medicine.revenueKobo),
          revenueComplete: medicine.unpricedRecordCount === 0,
        }))
        .sort((a, b) => b.unitsSold - a.unitsSold),
    },

    // B2B transfer sales are deliberately separate from customer sales.
    transferSales,
    procurement,
  });
});

module.exports = router;
