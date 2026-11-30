
'use client';

import { useEffect, useRef, useState } from 'react';
import { RequestBadge } from '@/components/StatusBadge';
import {
  EmptyState,
  ErrorState,
  Field,
  Icon,
  LoadingBlock,
  Modal,
  Pagination,
} from '@/components/ui';
import { useToast } from '@/contexts/ToastContext';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime, naira } from '@/lib/format';
import type { Pagination as Pg, RequestStatus } from '@/lib/types';
import { useApi } from '@/lib/useApi';

type DeliveryStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'COMPLETED'
  | 'CANCELLED';

type Action = 'accept' | 'reject' | 'complete';

type DeliveryRequestRow = {
  id: string;
  status: DeliveryStatus;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  deliveryAddress: string;
  quantity: number;
  unitPrice: number;
  total: number;
  createdAt: string;
  updatedAt: string;
  medicine: {
    name: string;
    strength: string;
    dosageForm: string;
  };
  batchNumber: string;
  expiryDate: string;
};

type Counts = Record<DeliveryStatus | 'total', number>;

const STATUS_OPTIONS: DeliveryStatus[] = [
  'PENDING',
  'ACCEPTED',
  'COMPLETED',
  'REJECTED',
  'CANCELLED',
];

const ACTION_COPY: Record<
  Action,
  { title: string; confirm: string; body: string; danger?: boolean }
> = {
  accept: {
    title: 'Accept this delivery request?',
    confirm: 'Accept and reserve stock',
    body: 'The requested units will be reserved in your inventory. You should contact the customer to confirm payment and delivery arrangements.',
  },
  reject: {
    title: 'Reject this delivery request?',
    confirm: 'Reject request',
    body: 'This request will be rejected. Any stock previously reserved for it will be released.',
    danger: true,
  },
  complete: {
    title: 'Mark delivery as completed?',
    confirm: 'Mark as delivered',
    body: 'Only proceed after the customer has received the medicine. The reserved units will be deducted from your inventory.',
  },
};

export default function DeliveryRequestsPage() {
  const toast = useToast();

  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [act, setAct] = useState<{
    row: DeliveryRequestRow;
    action: Action;
  } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [newRequestIds, setNewRequestIds] = useState<string[]>([]);

  const previousIds = useRef<Set<string> | null>(null);

  const summary = useApi<Counts>('/delivery-requests/summary');

  const list = useApi<{
    requests: DeliveryRequestRow[];
    pagination: Pg;
  }>('/delivery-requests', {
    status,
    page,
    pageSize: 10,
  });

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        summary.reload();
        list.reload();
      }
    }, 15000);

    return () => window.clearInterval(interval);
  }, [summary.reload, list.reload]);

  useEffect(() => {
    if (!list.data) return;

    const currentIds = new Set(
      list.data.requests.map((request) => request.id)
    );

    if (previousIds.current === null) {
      previousIds.current = currentIds;
      return;
    }

    const newIds = [...currentIds].filter(
      (id) => !previousIds.current!.has(id)
    );

    if (newIds.length > 0 && !status) {
      setNewRequestIds((previous) => [
        ...new Set([...previous, ...newIds]),
      ]);

      toast.success(
        `${newIds.length} new customer delivery request${newIds.length > 1 ? 's' : ''} received.`
      );
    }

    previousIds.current = currentIds;
  }, [list.data, status, toast]);

  async function confirm() {
    if (!act) return;

    setBusy(true);

    try {
      await api(`/delivery-requests/${act.row.id}/${act.action}`, {
        method: 'POST',
        auth: true,
        body: { note },
      });

      const messages: Record<Action, string> = {
        accept: 'Delivery request accepted and stock reserved.',
        reject: 'Delivery request rejected.',
        complete: 'Delivery marked as completed and stock deducted.',
      };

      toast.success(messages[act.action]);

      setAct(null);
      setNote('');
      summary.reload();
      list.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function changeStatus(value: string) {
    setStatus(value);
    setPage(1);
    setNewRequestIds([]);
    previousIds.current = null;
  }

  const counts = summary.data;
  const copy = act ? ACTION_COPY[act.action] : null;

  return (
    <div className="space-y-6 pb-8">
      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
              <Icon name="inbox" className="h-3.5 w-3.5" />
              Customer order management
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-gray-950 sm:text-3xl">
              Delivery requests
            </h1>

            <p className="mt-2 max-w-xl text-sm leading-6 text-gray-600">
              Manage medicine orders submitted by customers through the public
              medicine search. Review customer details and manage each request.
            </p>
          </div>

          <div className="rounded-xl bg-gray-50 px-4 py-3 sm:min-w-44">
            <p className="text-xs font-medium text-gray-500">
              Awaiting your response
            </p>
            <p className="mt-1 text-2xl font-bold text-gray-950">
              {counts ? counts.PENDING : '—'}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Pending customer requests
            </p>
          </div>
        </div>
      </section>

      <section className="space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {[
            {
              label: 'Total requests',
              value: counts?.total,
              icon: 'inbox' as const,
              bg: 'bg-gray-100',
              color: 'text-gray-700',
            },
            {
              label: 'Pending',
              value: counts?.PENDING,
              icon: 'alert' as const,
              bg: 'bg-amber-50',
              color: 'text-amber-700',
            },
            {
              label: 'Accepted',
              value: counts?.ACCEPTED,
              icon: 'package' as const,
              bg: 'bg-blue-50',
              color: 'text-blue-700',
            },
            {
              label: 'Completed',
              value: counts?.COMPLETED,
              icon: 'check' as const,
              bg: 'bg-emerald-50',
              color: 'text-emerald-700',
            },
            {
              label: 'Rejected / cancelled',
              value: counts
                ? counts.REJECTED + counts.CANCELLED
                : undefined,
              icon: 'x' as const,
              bg: 'bg-gray-100',
              color: 'text-gray-600',
            },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-gray-200 bg-white p-3.5 sm:p-4"
            >
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-lg ${item.bg} ${item.color}`}
                >
                  <Icon name={item.icon} className="h-4 w-4" />
                </div>
                <p className="text-xs font-medium text-gray-500">
                  {item.label}
                </p>
              </div>
              <p className="mt-3 text-xl font-bold text-gray-950">
                {item.value ?? '—'}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-gray-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <h2 className="font-semibold text-gray-950">
              Customer orders
            </h2>
            <p className="mt-1 text-xs text-gray-500">
              Review customer information and manage delivery requests.
            </p>
            <p className="mt-1 text-[11px] text-emerald-700">
              <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Automatically refreshes every 15 seconds
            </p>
          </div>

          <select
            aria-label="Filter delivery requests by status"
            className="input w-full sm:w-48"
            value={status}
            onChange={(event) => changeStatus(event.target.value)}
          >
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((value) => (
              <option key={value} value={value}>
                {value[0] + value.slice(1).toLowerCase()}
              </option>
            ))}
          </select>
        </div>

        <div className="border-b border-gray-100 bg-blue-50/60 px-4 py-3 sm:px-5">
          <div className="flex items-start gap-2">
            <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
            <p className="text-xs leading-5 text-blue-900">
              Accepting a request reserves the medicine. Contact the customer
              to confirm payment and delivery arrangements. Only mark a request
              as completed after the customer has received the medicine.
            </p>
          </div>
        </div>

        {list.loading && !list.data ? (
          <div className="p-5">
            <LoadingBlock />
          </div>
        ) : list.error ? (
          <div className="p-5">
            <ErrorState message={list.error} onRetry={list.reload} />
          </div>
        ) : !list.data?.requests.length ? (
          <div className="p-6">
            <EmptyState
              title={
                status
                  ? 'No requests with this status'
                  : 'No customer requests yet'
              }
              body={
                status
                  ? 'Try selecting another status.'
                  : 'When customers submit medicine orders through public medicine search, their requests will appear here.'
              }
            />
          </div>
        ) : (
          <>
            <ul className="divide-y divide-gray-100">
              {list.data.requests.map((request) => {
                const isNew = newRequestIds.includes(request.id);

                return (
                  <li
                    key={request.id}
                    className={`p-4 transition sm:p-5 ${
                      isNew
                        ? 'bg-emerald-50/60'
                        : 'hover:bg-gray-50/60'
                    }`}
                  >
                    <div className="flex flex-col gap-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-gray-950">
                              {request.medicine.name}
                            </h3>
                            <span className="text-sm text-gray-500">
                              {request.medicine.strength}
                            </span>
                            {isNew && (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                NEW
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-sm text-gray-600">
                            {request.medicine.dosageForm} · {request.quantity} unit(s) requested
                          </p>
                        </div>

                        <RequestBadge
                          status={request.status as RequestStatus}
                        />
                      </div>

                      <div className="grid gap-3 rounded-xl bg-gray-50 p-3 sm:grid-cols-2">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-gray-600">
                            <Icon name="pharmacy" className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium uppercase tracking-wide text-gray-400">
                              Customer
                            </p>
                            <p className="truncate text-sm font-semibold text-gray-800">
                              {request.customerName}
                            </p>
                            <a
                              href={`tel:${request.customerPhone}`}
                              className="text-xs text-blue-700 hover:underline"
                            >
                              {request.customerPhone}
                            </a>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-gray-600">
                            <Icon name="package" className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium uppercase tracking-wide text-gray-400">
                              Batch details
                            </p>
                            <p className="text-sm font-semibold text-gray-800">
                              {request.batchNumber || 'Not available'}
                            </p>
                            <p className="text-xs text-gray-500">
                              Expires {request.expiryDate || 'Not available'}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl border border-gray-100 p-3">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-gray-400">
                          Delivery address
                        </p>
                        <p className="mt-1 text-sm leading-6 text-gray-700">
                          {request.deliveryAddress}
                        </p>
                      </div>

                      {request.customerEmail && (
                        <p className="text-xs text-gray-500">
                          <Icon name="mail" className="mr-1 inline h-3.5 w-3.5" />
                          <a
                            href={`mailto:${request.customerEmail}`}
                            className="text-blue-700 hover:underline"
                          >
                            {request.customerEmail}
                          </a>
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap gap-x-5 gap-y-2">
                          <div>
                            <p className="text-[11px] text-gray-400">
                              Unit price
                            </p>
                            <p className="text-sm font-semibold text-gray-800">
                              {naira(request.unitPrice)}
                            </p>
                          </div>

                          <div>
                            <p className="text-[11px] text-gray-400">
                              Total value
                            </p>
                            <p className="text-sm font-bold text-gray-950">
                              {naira(request.total)}
                            </p>
                          </div>

                          <div>
                            <p className="text-[11px] text-gray-400">
                              Requested
                            </p>
                            <p className="text-sm font-medium text-gray-700">
                              {formatDateTime(request.createdAt)}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
                        {request.status === 'PENDING' && (
                          <>
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={() =>
                                setAct({ row: request, action: 'accept' })
                              }
                            >
                              <Icon name="check" className="h-4 w-4" />
                              Accept request
                            </button>

                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() =>
                                setAct({ row: request, action: 'reject' })
                              }
                            >
                              Reject
                            </button>
                          </>
                        )}

                        {request.status === 'ACCEPTED' && (
                          <>
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={() =>
                                setAct({ row: request, action: 'complete' })
                              }
                            >
                              <Icon name="check" className="h-4 w-4" />
                              Mark as delivered
                            </button>

                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() =>
                                setAct({ row: request, action: 'reject' })
                              }
                            >
                              Reject and release stock
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="border-t border-gray-100 px-4">
              <Pagination
                page={list.data.pagination.page}
                totalPages={list.data.pagination.totalPages}
                total={list.data.pagination.total}
                onPage={setPage}
              />
            </div>
          </>
        )}
      </section>

      <Modal
        open={!!act}
        title={copy?.title ?? ''}
        onClose={() => !busy && setAct(null)}
      >
        {act && copy && (
          <div className="space-y-4">
            <div className="rounded-xl bg-gray-50 p-4">
              <p className="font-semibold text-gray-900">
                {act.row.quantity} × {act.row.medicine.name}{' '}
                {act.row.medicine.strength}
              </p>
              <p className="mt-2 text-sm leading-5 text-gray-600">
                {copy.body}
              </p>
            </div>

            <Field label="Note (optional)" htmlFor="delivery-note">
              <input
                id="delivery-note"
                className="input"
                maxLength={300}
                placeholder="Add a note..."
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>

            <div className="flex justify-end gap-2">
              <button
                className="btn btn-secondary"
                onClick={() => setAct(null)}
                disabled={busy}
              >
                Back
              </button>

              <button
                className={`btn ${copy.danger ? 'btn-danger' : 'btn-primary'}`}
                onClick={confirm}
                disabled={busy}
              >
                {busy ? 'Working…' : copy.confirm}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
