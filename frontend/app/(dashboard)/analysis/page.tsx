
'use client';

import { useState } from 'react';
import {
  EmptyState,
  ErrorState,
  Field,
  Icon,
  LoadingBlock,
  PageCard,
  Spinner,
  StatCard,
} from '@/components/ui';
import { downloadCsv, errorMessage } from '@/lib/api';
import { formatDate, num, STOCK_META } from '@/lib/format';
import { useApi } from '@/lib/useApi';

type Counts = Record<
  'PENDING' | 'ACCEPTED' | 'REJECTED' | 'COMPLETED' | 'CANCELLED',
  number
>;

type SalesPeriod = {
  unitsSold: number;
  pricedUnitsSold: number;
  unpricedUnitsSold: number;
  revenue: number;
  pricedRecordCount: number;
  unpricedRecordCount: number;
};

type MedicineSales = SalesPeriod & {
  medicineId: string;
  name: string;
  strength: string | null;
  dosageForm: string | null;
  category: string | null;
  recordCount: number;
  revenueComplete: boolean;
};

type Summary = {
  window: { days: number; from: string; to: string };
  categories: { category: string; records: number; units: number }[];
  transfers: {
    incoming: Counts;
    outgoing: Counts;
    completed: number;
  };
  atRiskUnits: number;
  partners: number;
  sales: {
    recordCount: number;
    unitsSold: number;
    pricedUnitsSold: number;
    unpricedUnitsSold: number;
    pricedRecordCount: number;
    unpricedRecordCount: number;
    revenue: number;
    revenueComplete: boolean;
    unitsOnHand: number;
    salesToStockRatio: number | null;
    daily: (SalesPeriod & { date: string })[];
    monthly: (SalesPeriod & { month: string })[];
    byMedicine: MedicineSales[];
  };
  transferSales: {
    recordCount: number;
    units: number;
    revenue: number;
  };
  procurement: {
    recordCount: number;
    units: number;
    revenue: number;
  };
};

type ExportResult = {
  ok: boolean;
  text: string;
};

type ExportKey = 'inventory' | 'transfers' | 'sales';

type SalesView = 'daily' | 'monthly';
type SalesMetric = 'units' | 'revenue';

const STAGES: [string, keyof Counts, string][] = [
  ['Pending', 'PENDING', '#f59e0b'],
  ['Accepted, awaiting receipt', 'ACCEPTED', '#2563eb'],
  ['Completed', 'COMPLETED', '#16a34a'],
  ['Rejected', 'REJECTED', '#dc2626'],
  ['Cancelled', 'CANCELLED', '#9ca3af'],
];

const NGN = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  maximumFractionDigits: 2,
});

function money(value: number | null | undefined) {
  return NGN.format(Number(value || 0));
}

function Bars({
  rows,
  formatValue = num,
}: {
  rows: { label: string; value: number; color: string }[];
  formatValue?: (value: number) => string;
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));

  return (
    <ul className="space-y-4">
      {rows.map((row) => (
        <li key={row.label}>
          <div className="mb-2 flex items-center justify-between gap-3">
            <span className="min-w-0 text-sm text-gray-600">
              {row.label}
            </span>
            <span className="shrink-0 text-sm font-semibold tabular-nums text-gray-900">
              {formatValue(row.value)}
            </span>
          </div>

          <div className="h-2 overflow-hidden rounded-full bg-gray-100">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${(row.value / max) * 100}%`,
                background: row.color,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function MetricCard({
  label,
  value,
  description,
  tone = 'green',
}: {
  label: string;
  value: string;
  description: string;
  tone?: 'green' | 'blue' | 'purple' | 'orange';
}) {
  const tones = {
    green: 'bg-green-50/70 text-green-700',
    blue: 'bg-blue-50/70 text-blue-700',
    purple: 'bg-purple-50/70 text-purple-700',
    orange: 'bg-orange-50/70 text-orange-700',
  };

  return (
    <div className={`rounded-xl p-4 ${tones[tone]}`}>
      <p className="text-xs font-medium">{label}</p>
      <p className="mt-1 break-words text-xl font-bold tabular-nums text-gray-950">
        {value}
      </p>
      <p className="mt-1 text-xs text-gray-500">{description}</p>
    </div>
  );
}

export default function AnalysisPage() {
  const { data, error, loading, reload } = useApi<Summary>(
    '/analytics/summary'
  );

  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState('');
  const [salesView, setSalesView] = useState<SalesView>('daily');
  const [salesMetric, setSalesMetric] = useState<SalesMetric>('units');
  const [results, setResults] = useState<
    Record<string, ExportResult>
  >({});

  async function runExport(key: ExportKey) {
    setBusy(key);

    setResults((current) => ({
      ...current,
      [key]: { ok: true, text: '' },
    }));

    try {
      let output;

      if (key === 'inventory') {
        output = await downloadCsv('/reports/inventory.csv', { status });
      } else if (key === 'transfers') {
        output = await downloadCsv('/reports/transfers.csv', { from, to });
      } else {
        output = await downloadCsv('/reports/sales.csv', { from, to });
      }

      setResults((current) => ({
        ...current,
        [key]: {
          ok: true,
          text: `Downloaded ${output.filename} with ${output.rows} row${output.rows === 1 ? '' : 's'}.`,
        },
      }));
    } catch (err) {
      setResults((current) => ({
        ...current,
        [key]: {
          ok: false,
          text: errorMessage(err),
        },
      }));
    } finally {
      setBusy('');
    }
  }

  function exportNotice(key: string) {
    const result = results[key];

    if (!result?.text) return null;

    return (
      <div
        role={result.ok ? 'status' : 'alert'}
        className={`flex items-start gap-2 rounded-xl p-3 text-sm ${
          result.ok
            ? 'bg-green-50 text-green-800'
            : 'bg-red-50 text-red-700'
        }`}
      >
        <Icon
          name={result.ok ? 'checkCircle' : 'warningCircle'}
          className="mt-0.5 h-4 w-4 shrink-0"
        />
        <p>{result.text}</p>
      </div>
    );
  }

  if (loading && !data) return <LoadingBlock />;

  if (error || !data) {
    return (
      <div className="card">
        <ErrorState
          message={error || 'No analytics data available.'}
          onRetry={reload}
        />
      </div>
    );
  }

  const { sales, transfers } = data;

  const totalIncoming = Object.values(transfers.incoming).reduce(
    (sum, value) => sum + value,
    0
  );

  const totalOutgoing = Object.values(transfers.outgoing).reduce(
    (sum, value) => sum + value,
    0
  );

  const totalCategoryUnits = data.categories.reduce(
    (sum, category) => sum + category.units,
    0
  );

  const invalidDates = !!from && !!to && from > to;

  const periodRows =
    salesView === 'daily'
      ? sales.daily.slice(-14).map((item) => ({
          label: formatDate(item.date),
          value:
            salesMetric === 'revenue'
              ? item.revenue
              : item.unitsSold,
          color: '#16a34a',
        }))
      : sales.monthly.map((item) => ({
          label: item.month,
          value:
            salesMetric === 'revenue'
              ? item.revenue
              : item.unitsSold,
          color: '#2563eb',
        }));

  const periodTotal = periodRows.reduce(
    (sum, item) => sum + item.value,
    0
  );

  const medicineRows = sales.byMedicine.slice(0, 10);

  return (
    <div className="min-w-0 space-y-6 overflow-x-clip">
      {/* Page introduction */}
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <span className="mb-2 inline-flex rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
            Business performance
          </span>

          <h1 className="text-2xl font-bold tracking-tight text-gray-950">
            Reports & Analytics
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Understand your stock, sales revenue, pharmacy transfers and
            business performance.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start rounded-xl border border-gray-100 bg-white px-3 py-2.5 sm:self-center">
          <Icon name="chart" className="h-4 w-4 text-blue-600" />
          <div>
            <p className="text-xs font-medium text-gray-800">
              Reporting period
            </p>
            <p className="text-xs text-gray-500">
              {formatDate(data.window.from)} – {formatDate(data.window.to)}
            </p>
          </div>
        </div>
      </section>

      {/* Performance overview */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-900">
            Performance overview
          </h2>
          <span className="text-xs text-gray-400">
            Based on available records
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Sales-to-stock ratio"
            value={sales.salesToStockRatio ?? 'n/a'}
            icon="chart"
            tone="green"
            hint={
              sales.salesToStockRatio === null
                ? 'Needs recorded sales and stock'
                : `${num(sales.unitsSold)} sold ÷ ${num(sales.unitsOnHand)} on hand`
            }
          />

          <StatCard
            label="Retail revenue"
            value={money(sales.revenue)}
            icon="chart"
            tone="blue"
            hint={
              sales.revenueComplete
                ? 'All recorded sales have prices'
                : 'Only sales with recorded prices'
            }
          />

          <StatCard
            label="At-risk units"
            value={num(data.atRiskUnits)}
            icon="alert"
            tone="orange"
            hint="Near-expiry and expired units"
          />

          <StatCard
            label="Verified partners"
            value={data.partners}
            icon="users"
            tone="purple"
            hint="Verified pharmacy network"
          />
        </div>
      </section>

      {/* Sales-to-stock explanation */}
      <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-blue-600">
            <Icon name="chart" className="h-4 w-4" />
          </span>

          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-900">
              Understanding your sales-to-stock ratio
            </p>

            <p className="mt-1 text-xs leading-relaxed text-gray-600">
              This is units sold during the last {data.window.days} days
              divided by usable units currently on hand. It is a rough
              performance guide, not accounting inventory turnover.
              It only includes sales recorded in PharmaCycle.AI.
            </p>

            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs">
              <span className="text-gray-600">
                <strong className="text-gray-900">
                  {num(sales.unitsSold)}
                </strong>{' '}
                units sold
              </span>

              <span className="text-gray-600">
                <strong className="text-gray-900">
                  {num(sales.unitsOnHand)}
                </strong>{' '}
                units on hand
              </span>

              <span className="text-gray-600">
                <strong className="text-gray-900">
                  {sales.recordCount}
                </strong>{' '}
                sales records
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Sales activity */}
      <PageCard
        title="Sales activity"
        action={
          <span className="text-xs text-gray-400">
            {num(sales.unitsSold)} units in {data.window.days} days
          </span>
        }
      >
        <div className="space-y-5 p-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-sm font-semibold text-gray-900">
                Sales performance over time
              </h3>
              <p className="mt-1 text-xs text-gray-500">
                Compare quantities sold and revenue by day or month.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <div className="inline-flex w-fit rounded-lg bg-gray-100 p-1">
                <button
                  type="button"
                  onClick={() => setSalesView('daily')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    salesView === 'daily'
                      ? 'bg-white text-gray-900 shadow-sm'
                      : 'text-gray-500 hover:text-gray-800'
                  }`}
                >
                  Daily
                </button>

                <button
                  type="button"
                  onClick={() => setSalesView('monthly')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    salesView === 'monthly'
                      ? 'bg-white text-gray-900 shadow-sm'
                      : 'text-gray-500 hover:text-gray-800'
                  }`}
                >
                  Monthly
                </button>
              </div>

              <div className="inline-flex w-fit rounded-lg bg-gray-100 p-1">
                <button
                  type="button"
                  onClick={() => setSalesMetric('units')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    salesMetric === 'units'
                      ? 'bg-white text-gray-900 shadow-sm'
                      : 'text-gray-500 hover:text-gray-800'
                  }`}
                >
                  Units
                </button>

                <button
                  type="button"
                  onClick={() => setSalesMetric('revenue')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    salesMetric === 'revenue'
                      ? 'bg-white text-gray-900 shadow-sm'
                      : 'text-gray-500 hover:text-gray-800'
                  }`}
                >
                  Revenue
                </button>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <MetricCard
              label="Total units sold"
              value={num(sales.unitsSold)}
              description="Across the reporting period"
              tone="green"
            />

            <MetricCard
              label="Recorded retail revenue"
              value={money(sales.revenue)}
              description="Revenue from sales with recorded prices"
              tone="blue"
            />

            <MetricCard
              label="Priced units sold"
              value={num(sales.pricedUnitsSold)}
              description="Units included in revenue calculations"
              tone="purple"
            />

            <MetricCard
              label="Historical unpriced units"
              value={num(sales.unpricedUnitsSold)}
              description="Units sold before prices were recorded"
              tone="orange"
            />
          </div>

          <div className="rounded-xl border border-gray-100 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-gray-900">
                {salesView === 'daily' ? 'Daily' : 'Monthly'}{' '}
                {salesMetric === 'units' ? 'units sold' : 'revenue'}
              </p>

              <p className="text-sm font-semibold tabular-nums text-gray-900">
                {salesMetric === 'units'
                  ? `${num(periodTotal)} units`
                  : money(periodTotal)}
              </p>
            </div>

            {periodRows.length > 0 ? (
              <Bars
                rows={periodRows}
                formatValue={
                  salesMetric === 'revenue' ? money : num
                }
              />
            ) : (
              <EmptyState
                title="No sales recorded yet"
                body="Record sales from your inventory to see daily and monthly performance here."
              />
            )}
          </div>

          {!sales.revenueComplete && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <Icon
                name="alert"
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
              />
              <div>
                <p className="text-sm font-semibold text-amber-900">
                  Some historical sales have no recorded price
                </p>
                <p className="mt-1 text-xs leading-relaxed text-amber-800">
                  {num(sales.unpricedUnitsSold)} units across{' '}
                  {num(sales.unpricedRecordCount)} sales records have no
                  stored selling price. They are included in units sold
                  but excluded from revenue. No current price is used to
                  estimate historical revenue.
                </p>
              </div>
            </div>
          )}

          <p className="text-xs leading-relaxed text-gray-400">
            Revenue is calculated from stored sale prices multiplied by
            quantities sold. Historical records without a stored price
            remain unpriced and are not treated as zero-value sales.
          </p>
        </div>
      </PageCard>

      {/* Revenue by medicine */}
      <PageCard
        title="Sales by medicine"
        action={
          <span className="text-xs text-gray-400">
            Top {Math.min(medicineRows.length, 10)} medicines
          </span>
        }
      >
        <div className="space-y-4 p-5">
          <p className="text-xs text-gray-500">
            Compare units sold and recorded revenue for individual
            medicines during the reporting period.
          </p>

          {medicineRows.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead>
                  <tr className="border-b border-gray-100 text-xs text-gray-500">
                    <th className="px-3 py-3 font-medium">Medicine</th>
                    <th className="px-3 py-3 text-right font-medium">
                      Units sold
                    </th>
                    <th className="px-3 py-3 text-right font-medium">
                      Priced units
                    </th>
                    <th className="px-3 py-3 text-right font-medium">
                      Revenue
                    </th>
                    <th className="px-3 py-3 text-right font-medium">
                      Price status
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {medicineRows.map((medicine) => (
                    <tr
                      key={medicine.medicineId}
                      className="border-b border-gray-50 last:border-0"
                    >
                      <td className="px-3 py-3">
                        <p className="font-medium text-gray-900">
                          {medicine.name}
                        </p>
                        <p className="mt-0.5 text-xs text-gray-400">
                          {[medicine.strength, medicine.dosageForm]
                            .filter(Boolean)
                            .join(' · ') || medicine.category || 'Medicine'}
                        </p>
                      </td>

                      <td className="px-3 py-3 text-right tabular-nums text-gray-700">
                        {num(medicine.unitsSold)}
                      </td>

                      <td className="px-3 py-3 text-right tabular-nums text-gray-700">
                        {num(medicine.pricedUnitsSold)}
                      </td>

                      <td className="px-3 py-3 text-right font-semibold tabular-nums text-gray-900">
                        {medicine.revenueComplete
                          ? money(medicine.revenue)
                          : `${money(medicine.revenue)}*`}
                      </td>

                      <td className="px-3 py-3 text-right">
                        {medicine.revenueComplete ? (
                          <span className="inline-flex rounded-full bg-green-50 px-2 py-1 text-xs font-medium text-green-700">
                            Complete
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700">
                            Partial
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="No medicine sales yet"
              body="Medicine-level sales performance will appear here when sales are recorded."
            />
          )}

          {medicineRows.some((medicine) => !medicine.revenueComplete) && (
            <p className="text-xs text-gray-400">
              * Partial revenue: some units for this medicine have no
              recorded historical price and are excluded from the amount.
            </p>
          )}

          {sales.byMedicine.length > 10 && (
            <p className="text-xs text-gray-400">
              Showing the first 10 medicines in the report.
            </p>
          )}
        </div>
      </PageCard>

      {/* B2B transfer sales and procurement */}
      <section>
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-gray-900">
            Pharmacy transfer finances
          </h2>
          <p className="mt-1 text-xs text-gray-500">
            Business-to-business transfers are separate from retail
            customer sales.
          </p>
        </div>

        <div className="grid gap-5 xl:grid-cols-2">
          <PageCard title="Transfer sales">
            <div className="space-y-4 p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-green-50 text-green-700">
                  <Icon name="trendingUp" className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">
                    Revenue from supplying pharmacies
                  </h3>
                  <p className="mt-1 text-xs text-gray-500">
                    Completed transfers where your pharmacy supplied
                    another pharmacy.
                  </p>
                </div>
              </div>

              <p className="text-2xl font-bold tabular-nums text-gray-950">
                {money(data.transferSales.revenue)}
              </p>

              <div className="grid grid-cols-2 gap-3">
                <MetricCard
                  label="Completed records"
                  value={num(data.transferSales.recordCount)}
                  description="Supplier-side transfers"
                  tone="green"
                />
                <MetricCard
                  label="Units supplied"
                  value={num(data.transferSales.units)}
                  description="Units transferred out"
                  tone="blue"
                />
              </div>
            </div>
          </PageCard>

          <PageCard title="Procurement">
            <div className="space-y-4 p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-purple-50 text-purple-700">
                  <Icon name="shoppingCart" className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">
                    Purchases from other pharmacies
                  </h3>
                  <p className="mt-1 text-xs text-gray-500">
                    Completed transfers where your pharmacy received
                    stock from another pharmacy.
                  </p>
                </div>
              </div>

              <p className="text-2xl font-bold tabular-nums text-gray-950">
                {money(data.procurement.revenue)}
              </p>

              <div className="grid grid-cols-2 gap-3">
                <MetricCard
                  label="Completed records"
                  value={num(data.procurement.recordCount)}
                  description="Buyer-side transfers"
                  tone="purple"
                />
                <MetricCard
                  label="Units received"
                  value={num(data.procurement.units)}
                  description="Units transferred in"
                  tone="blue"
                />
              </div>
            </div>
          </PageCard>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-gray-400">
          Transfer sales and procurement are reported separately from
          retail revenue. Procurement represents stock acquisition,
          not retail sales. These figures are based on completed
          transfers and their recorded amounts.
        </p>
      </section>

      {/* Inventory and transfer analytics */}
      <section className="grid min-w-0 gap-5 xl:grid-cols-2">
        <PageCard
          title="Inventory by category"
          action={
            <span className="text-xs text-gray-400">
              {num(totalCategoryUnits)} units
            </span>
          }
        >
          <div className="p-5">
            {data.categories.length ? (
              <>
                <p className="mb-5 text-xs text-gray-500">
                  Distribution of your recorded stock across medicine
                  categories.
                </p>

                <Bars
                  rows={data.categories.slice(0, 8).map((category) => ({
                    label: `${category.category} (${category.records} records)`,
                    value: category.units,
                    color: '#16a34a',
                  }))}
                />

                {data.categories.length > 8 && (
                  <p className="mt-4 text-xs text-gray-400">
                    Showing the top 8 categories.
                  </p>
                )}
              </>
            ) : (
              <EmptyState
                title="No inventory yet"
                body="Add inventory to start seeing category analysis."
              />
            )}
          </div>
        </PageCard>

        <PageCard
          title="Transfer pipeline"
          action={
            <span className="text-xs text-gray-400">
              {num(totalIncoming + totalOutgoing)} requests
            </span>
          }
        >
          <div className="space-y-7 p-5">
            {(
              [
                {
                  key: 'incoming',
                  title: 'Incoming requests',
                  subtitle: 'Requests from pharmacies that want your stock',
                  counts: transfers.incoming,
                  total: totalIncoming,
                },
                {
                  key: 'outgoing',
                  title: 'Outgoing requests',
                  subtitle: 'Requests you have made to other pharmacies',
                  counts: transfers.outgoing,
                  total: totalOutgoing,
                },
              ] as const
            ).map((direction) => (
              <div key={direction.key}>
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900">
                      {direction.title}
                    </h3>
                    <p className="mt-1 text-xs text-gray-400">
                      {direction.subtitle}
                    </p>
                  </div>

                  <span className="rounded-lg bg-gray-50 px-2.5 py-1 text-sm font-semibold tabular-nums text-gray-800">
                    {direction.total}
                  </span>
                </div>

                {direction.total > 0 ? (
                  <Bars
                    rows={STAGES.map(([label, key, color]) => ({
                      label,
                      value: direction.counts[key],
                      color,
                    }))}
                  />
                ) : (
                  <p className="rounded-xl bg-gray-50 p-3 text-sm text-gray-500">
                    No transfer requests yet.
                  </p>
                )}
              </div>
            ))}
          </div>
        </PageCard>
      </section>

      {/* Export centre */}
      <section className="space-y-4">
        <div>
          <span className="mb-2 inline-flex rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700">
            Data & exports
          </span>

          <h2 className="text-xl font-bold text-gray-900">
            Export centre
          </h2>

          <p className="mt-1 text-sm text-gray-500">
            Download your pharmacy records for bookkeeping, analysis and
            business reporting.
          </p>
        </div>

        <div className="grid min-w-0 gap-5 xl:grid-cols-2">
          {/* Inventory export */}
          <PageCard title="Inventory report">
            <div className="space-y-5 p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-green-50 text-green-700">
                  <Icon name="package" className="h-5 w-5" />
                </span>

                <div>
                  <h3 className="text-sm font-semibold text-gray-900">
                    Export inventory records
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-gray-500">
                    Download your medicine records, batches, quantities
                    and prices.
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-gray-50 p-4">
                <p className="text-xs leading-relaxed text-gray-600">
                  Includes every matching inventory record, not just the
                  current page. Prices are in naira, and NAFDAC numbers
                  are exported as entered.
                </p>
              </div>

              <Field label="Filter by stock status" htmlFor="rp-status">
                <select
                  id="rp-status"
                  className="input"
                  value={status}
                  onChange={(event) => setStatus(event.target.value)}
                >
                  <option value="">All statuses</option>
                  {Object.entries(STOCK_META).map(([key, value]) => (
                    <option key={key} value={key}>
                      {value.label}
                    </option>
                  ))}
                </select>
              </Field>

              <button
                className="btn btn-primary w-full"
                onClick={() => runExport('inventory')}
                disabled={!!busy}
              >
                {busy === 'inventory' ? (
                  <Spinner className="h-4 w-4" />
                ) : (
                  <Icon name="download" className="h-4 w-4" />
                )}
                {busy === 'inventory'
                  ? 'Preparing report…'
                  : 'Download inventory CSV'}
              </button>

              {exportNotice('inventory')}
            </div>
          </PageCard>

          {/* Transfer export */}
          <PageCard title="Transfer report">
            <div className="space-y-5 p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                  <Icon name="repeat" className="h-5 w-5" />
                </span>

                <div>
                  <h3 className="text-sm font-semibold text-gray-900">
                    Export transfer records
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-gray-500">
                    Download incoming and outgoing pharmacy transfer
                    requests.
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-gray-50 p-4">
                <p className="text-xs leading-relaxed text-gray-600">
                  Filter requests by the date they were made. Leave both
                  dates empty to export all available transfer records.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="From date" htmlFor="rp-from">
                  <input
                    id="rp-from"
                    type="date"
                    className="input"
                    value={from}
                    onChange={(event) => setFrom(event.target.value)}
                    max={to || undefined}
                  />
                </Field>

                <Field label="To date (inclusive)" htmlFor="rp-to">
                  <input
                    id="rp-to"
                    type="date"
                    className="input"
                    value={to}
                    onChange={(event) => setTo(event.target.value)}
                    min={from || undefined}
                  />
                </Field>
              </div>

              {invalidDates && (
                <p className="text-sm text-red-700">
                  The start date must be on or before the end date.
                </p>
              )}

              <button
                className="btn btn-primary w-full"
                onClick={() => runExport('transfers')}
                disabled={!!busy || invalidDates}
              >
                {busy === 'transfers' ? (
                  <Spinner className="h-4 w-4" />
                ) : (
                  <Icon name="download" className="h-4 w-4" />
                )}
                {busy === 'transfers'
                  ? 'Preparing report…'
                  : 'Download transfers CSV'}
              </button>

              {exportNotice('transfers')}
            </div>
          </PageCard>

          {/* Sales export */}
          <PageCard title="Sales report">
            <div className="space-y-5 p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-purple-50 text-purple-700">
                  <Icon name="chart" className="h-5 w-5" />
                </span>

                <div>
                  <h3 className="text-sm font-semibold text-gray-900">
                    Export sales records
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-gray-500">
                    Download recorded medicine sales, quantities, unit
                    prices and calculated sale amounts.
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-gray-50 p-4">
                <p className="text-xs leading-relaxed text-gray-600">
                  Includes medicine details, units sold, sale dates,
                  unit selling prices and total amounts in naira.
                  Historical sales without a stored price are marked
                  as not recorded instead of being estimated.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="From date" htmlFor="sales-from">
                  <input
                    id="sales-from"
                    type="date"
                    className="input"
                    value={from}
                    onChange={(event) => setFrom(event.target.value)}
                    max={to || undefined}
                  />
                </Field>

                <Field label="To date (inclusive)" htmlFor="sales-to">
                  <input
                    id="sales-to"
                    type="date"
                    className="input"
                    value={to}
                    onChange={(event) => setTo(event.target.value)}
                    min={from || undefined}
                  />
                </Field>
              </div>

              {invalidDates && (
                <p className="text-sm text-red-700">
                  The start date must be on or before the end date.
                </p>
              )}

              <button
                className="btn btn-primary w-full"
                onClick={() => runExport('sales')}
                disabled={!!busy || invalidDates}
              >
                {busy === 'sales' ? (
                  <Spinner className="h-4 w-4" />
                ) : (
                  <Icon name="download" className="h-4 w-4" />
                )}
                {busy === 'sales'
                  ? 'Preparing report…'
                  : 'Download sales CSV'}
              </button>

              {exportNotice('sales')}
            </div>
          </PageCard>
        </div>
      </section>

      {/* Export information */}
      <div className="flex items-start gap-3 rounded-xl border border-gray-100 bg-white p-4">
        <Icon
          name="file"
          className="mt-0.5 h-5 w-5 shrink-0 text-gray-500"
        />
        <div>
          <p className="text-sm font-semibold text-gray-900">
            About your reports
          </p>
          <p className="mt-1 text-xs leading-relaxed text-gray-500">
            Analytics are generated from records currently available in
            your PharmaCycle.AI account. Retail revenue only includes
            sales with recorded prices. Historical unpriced sales are
            still counted as units sold but are excluded from revenue.
            Completed B2B transfer sales and procurement are reported
            separately from retail sales. CSV exports can be opened with
            Microsoft Excel, Google Sheets or other spreadsheet
            applications.
          </p>
        </div>
      </div>
    </div>
  );
}
