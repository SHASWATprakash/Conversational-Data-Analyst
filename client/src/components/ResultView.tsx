import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ChatSuccess } from "../types";

interface ResultViewProps {
  result: ChatSuccess;
}

const chartColors = ["#087f8c", "#f0a45d", "#668f73", "#9170b6", "#d66d72"];

export function ResultView({ result }: ResultViewProps) {
  switch (result.visualizationType) {
    case "text":
      return null;
    case "kpi":
      return <KpiCards data={result.data} />;
    case "table":
      return <DataTable data={result.data} />;
    case "bar":
      return <BarVisualization data={result.data} />;
    case "line":
      return <LineVisualization data={result.data} />;
  }
}

export function DataTable({ data }: { data: Array<Record<string, unknown>> }) {
  const columns = [...new Set(data.flatMap((row) => Object.keys(row)))];
  if (columns.length === 0) return <p className="empty-result">No matching rows.</p>;

  return (
    <div className="table-scroll">
      <table className="result-table">
        <thead>
          <tr>
            {columns.map((column) => <th key={column}>{formatLabel(column)}</th>)}
          </tr>
        </thead>
        <tbody>
          {data.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {columns.map((column) => (
                <td key={column}>{formatValue(row[column], column)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function KpiCards({ data }: { data: Array<Record<string, unknown>> }) {
  const cards = data.flatMap((row, rowIndex) =>
    Object.entries(row)
      .filter(([, value]) => typeof value === "number")
      .map(([label, value]) => ({ label, value, rowIndex, context: getRowContext(row, label) })),
  );
  if (cards.length === 0) return <p className="empty-result">No KPI values are available.</p>;

  return (
    <div className="kpi-grid">
      {cards.map((card) => (
        <div className="kpi-card" key={`${card.rowIndex}-${card.label}`}>
          <span className="kpi-label">{formatLabel(card.label)}</span>
          <strong>{formatValue(card.value, card.label)}</strong>
          {card.context && <span className="kpi-context">{card.context}</span>}
        </div>
      ))}
    </div>
  );
}

function BarVisualization({ data }: { data: Array<Record<string, unknown>> }) {
  const labelKey = findColumn(data, ["branch_name", "segment", "month", "city"]);
  const valueKey = findNumericColumn(data, ["rejection_rate_percent", "applications_count"]);
  if (!labelKey || !valueKey || data.length === 0) {
    return <p className="empty-result">There is not enough data to draw a chart.</p>;
  }

  return (
    <div className="chart-wrap" role="img" aria-label={`${formatLabel(valueKey)} by ${formatLabel(labelKey)}`}>
      <ResponsiveContainer width="100%" height={280}>
        <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
          <CartesianGrid stroke="#e8edf0" vertical={false} />
          <XAxis dataKey={labelKey} tickLine={false} axisLine={false} />
          <YAxis tickLine={false} axisLine={false} width={48} />
          <Tooltip formatter={(value) => formatValue(value, valueKey)} />
          <Bar dataKey={valueKey} fill={chartColors[0]} radius={[5, 5, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
      <span className="chart-caption">{formatLabel(valueKey)}</span>
    </div>
  );
}

function LineVisualization({ data }: { data: Array<Record<string, unknown>> }) {
  const monthKey = findColumn(data, ["month"]);
  const segmentKey = findColumn(data, ["segment"]);
  const valueKey = findNumericColumn(data, ["applications_count"]);
  if (!monthKey || !segmentKey || !valueKey || data.length === 0) {
    return <p className="empty-result">There is not enough data to draw a chart.</p>;
  }

  const series = [...new Set(data.map((row) => stringValue(row[segmentKey])))];
  const grouped = new Map<string, Record<string, string | number>>();
  for (const row of data) {
    const month = stringValue(row[monthKey]);
    const item = grouped.get(month) ?? { [monthKey]: month };
    item[stringValue(row[segmentKey])] = numberValue(row[valueKey]);
    grouped.set(month, item);
  }

  return (
    <div className="chart-wrap" role="img" aria-label="Monthly onboarding applications by segment">
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={[...grouped.values()]} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
          <CartesianGrid stroke="#e8edf0" vertical={false} />
          <XAxis dataKey={monthKey} tickLine={false} axisLine={false} />
          <YAxis tickLine={false} axisLine={false} width={48} />
          <Tooltip />
          <Legend />
          {series.map((segment, index) => (
            <Line
              key={segment}
              type="monotone"
              dataKey={segment}
              stroke={chartColors[index % chartColors.length]}
              strokeWidth={2.5}
              dot={{ r: 3 }}
              activeDot={{ r: 5 }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function findColumn(
  data: Array<Record<string, unknown>>,
  preferred: string[],
): string | undefined {
  const columns = new Set(data.flatMap((row) => Object.keys(row)));
  return preferred.find((column) => columns.has(column)) ??
    [...columns].find((column) => data.some((row) => typeof row[column] === "string"));
}

function findNumericColumn(
  data: Array<Record<string, unknown>>,
  preferred: string[],
): string | undefined {
  const columns = new Set(data.flatMap((row) => Object.keys(row)));
  return preferred.find((column) => columns.has(column)) ??
    [...columns].find((column) => data.some((row) => typeof row[column] === "number"));
}

function formatValue(value: unknown, column: string): string {
  if (typeof value === "number") {
    if (/inr|amount|value/i.test(column)) {
      return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
      }).format(value);
    }
    if (/percent|rate/i.test(column)) return `${value.toLocaleString("en-IN")}%`;
    return value.toLocaleString("en-IN");
  }
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function formatLabel(value: string): string {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function getRowContext(row: Record<string, unknown>, label: string): string {
  const context = Object.entries(row).find(
    ([key, value]) => key !== label && typeof value === "string",
  );
  return context ? String(context[1]) : "";
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : String(value ?? "");
}

function numberValue(value: unknown): number {
  return typeof value === "number" ? value : 0;
}
