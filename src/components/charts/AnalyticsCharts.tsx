import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
  type ChartOptions,
} from 'chart.js';
import { Bar, Doughnut, Line } from 'react-chartjs-2';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  LineElement,
  PointElement,
  Filler,
  Tooltip,
  Legend,
);

const FONT_FAMILY = "'DM Sans', system-ui, sans-serif";

export function SubjectBarChart({
  labels,
  averages,
  goodThreshold = 75,
  moderateThreshold = 50,
  height = 260,
}: {
  labels: string[];
  averages: number[];
  goodThreshold?: number;
  moderateThreshold?: number;
  height?: number;
}) {
  if (labels.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center text-sm text-slate-500">
        No subject data available yet.
      </div>
    );
  }

  const colors = averages.map((val) => {
    if (val >= goodThreshold) return '#0d9488';
    if (val >= moderateThreshold) return '#0f2942';
    return '#dc2626';
  });

  const data = {
    labels,
    datasets: [
      {
        label: 'Score (%)',
        data: averages,
        backgroundColor: colors,
        borderRadius: 6,
        maxBarThickness: 44,
      },
    ],
  };

  const options: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#0f2942',
        padding: 10,
        titleFont: { family: FONT_FAMILY, size: 12, weight: 'bold' },
        bodyFont: { family: FONT_FAMILY, size: 12 },
        callbacks: {
          label: (ctx) => `${ctx.parsed.y}%`,
        },
      },
    },
    scales: {
      y: {
        min: 0,
        max: 100,
        grid: { color: '#e2e8f0' },
        ticks: {
          font: { family: FONT_FAMILY, size: 11 },
          color: '#64748b',
          callback: (value) => `${value}%`,
        },
      },
      x: {
        grid: { display: false },
        ticks: {
          font: { family: FONT_FAMILY, size: 11 },
          color: '#334155',
        },
      },
    },
  };

  return (
    <div style={{ height }}>
      <Bar data={data} options={options} />
    </div>
  );
}

export function PerformanceDoughnutChart({
  good,
  moderate,
  needsImprovement,
  height = 240,
}: {
  good: number;
  moderate: number;
  needsImprovement: number;
  height?: number;
}) {
  const total = good + moderate + needsImprovement;
  if (total === 0) {
    return (
      <div className="flex h-52 items-center justify-center text-sm text-slate-500">
        No performance distribution data yet.
      </div>
    );
  }

  const data = {
    labels: ['Good', 'Moderate', 'Needs Improvement'],
    datasets: [
      {
        data: [good, moderate, needsImprovement],
        backgroundColor: ['#0d9488', '#3b82f6', '#dc2626'],
        borderColor: '#ffffff',
        borderWidth: 3,
      },
    ],
  };

  const options: ChartOptions<'doughnut'> = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '64%',
    plugins: {
      legend: {
        position: 'bottom',
        labels: {
          boxWidth: 12,
          padding: 16,
          font: { family: FONT_FAMILY, size: 12 },
          color: '#334155',
        },
      },
      tooltip: {
        backgroundColor: '#0f2942',
        padding: 10,
        bodyFont: { family: FONT_FAMILY, size: 12 },
        callbacks: {
          label: (ctx) => {
            const val = Number(ctx.raw);
            const pct = total ? ((val / total) * 100).toFixed(1) : '0.0';
            return `${ctx.label}: ${val} (${pct}%)`;
          },
        },
      },
    },
  };

  return (
    <div style={{ height }}>
      <Doughnut data={data} options={options} />
    </div>
  );
}

export function DepartmentComparisonChart({
  labels,
  averages,
  height = 240,
}: {
  labels: string[];
  averages: number[];
  height?: number;
}) {
  if (labels.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center text-sm text-slate-500">
        No department comparison data available yet.
      </div>
    );
  }

  const data = {
    labels,
    datasets: [
      {
        label: 'Department Average (%)',
        data: averages,
        backgroundColor: '#1e4d77',
        borderRadius: 6,
        maxBarThickness: 56,
      },
    ],
  };

  const options: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: 'y',
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#0f2942',
        padding: 10,
        callbacks: {
          label: (ctx) => `${ctx.parsed.x}% avg`,
        },
      },
    },
    scales: {
      x: {
        min: 0,
        max: 100,
        grid: { color: '#e2e8f0' },
        ticks: {
          font: { family: FONT_FAMILY, size: 11 },
          color: '#64748b',
          callback: (value) => `${value}%`,
        },
      },
      y: {
        grid: { display: false },
        ticks: {
          font: { family: FONT_FAMILY, size: 12 },
          color: '#334155',
        },
      },
    },
  };

  return (
    <div style={{ height }}>
      <Bar data={data} options={options} />
    </div>
  );
}

export function TrendLineChart({
  labels,
  values,
  height = 240,
}: {
  labels: string[];
  values: number[];
  height?: number;
}) {
  if (labels.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center text-sm text-slate-500">
        Upload historical semester records to view performance trends.
      </div>
    );
  }

  const data = {
    labels,
    datasets: [
      {
        label: 'Average Marks (%)',
        data: values,
        borderColor: '#0d9488',
        backgroundColor: 'rgba(13, 148, 136, 0.12)',
        fill: true,
        tension: 0.3,
        pointRadius: 5,
        pointBackgroundColor: '#0f2942',
        pointBorderColor: '#ffffff',
        pointBorderWidth: 2,
      },
    ],
  };

  const options: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#0f2942',
        padding: 10,
        callbacks: {
          label: (ctx) => `${ctx.parsed.y}%`,
        },
      },
    },
    scales: {
      y: {
        min: 0,
        max: 100,
        grid: { color: '#e2e8f0' },
        ticks: {
          font: { family: FONT_FAMILY, size: 11 },
          color: '#64748b',
          callback: (v) => `${v}%`,
        },
      },
      x: {
        grid: { display: false },
        ticks: {
          font: { family: FONT_FAMILY, size: 11 },
          color: '#334155',
        },
      },
    },
  };

  return (
    <div style={{ height }}>
      <Line data={data} options={options} />
    </div>
  );
}
