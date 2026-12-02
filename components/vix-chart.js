import { useEffect, useMemo, useRef, useState } from "react";
import {
  CartesianGrid,
  Dot,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

// 交易时段（当日分钟数），午休 11:30 - 13:00 无数据
const SESSION_START = 9 * 60 + 30;
const LUNCH_START = 11 * 60 + 30;
const LUNCH_END = 13 * 60;

const formatMinuteOfDay = value => {
  const total = Math.round(value);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return `${hours}:${String(minutes).padStart(2, "0")}`;
};

// 分钟图刻度：落在整点/半点上，跳过午休区间的空档，避免出现"没有数据的时间刻度"
const buildMinuteTicks = (data, width) => {
  const values = data.map(item => item.minuteOfDay).filter(value => Number.isFinite(value));
  if (values.length === 0) {
    return [];
  }
  const min = Math.max(SESSION_START, Math.min(...values));
  const max = Math.max(...values);
  // 窄屏用整点、宽屏用半点，保证标签之间留出足够间距
  const step = width > 0 && width < 460 ? 60 : 30;
  const ticks = [];

  for (let tick = Math.floor(min / step) * step; tick <= max; tick += step) {
    if (tick > LUNCH_START && tick < LUNCH_END) {
      continue;
    }
    ticks.push(tick);
  }
  if (ticks.length === 0) {
    ticks.push(min);
  }
  return ticks;
};

// 日线图刻度：每月第一个交易日一个刻度，并按宽度抽稀，避免标签互相重叠
const buildDailyTicks = (data, width) => {
  const monthStarts = [];
  let previousKey = null;
  data.forEach(item => {
    const [year, month] = String(item.date ?? "").split("/");
    if (!year || !month) {
      return;
    }
    const key = `${year}/${month}`;
    if (key !== previousKey) {
      previousKey = key;
      monthStarts.push(item.date);
    }
  });
  const maxTicks = width > 0 && width < 460 ? 4 : 6;
  if (monthStarts.length <= maxTicks) {
    return monthStarts;
  }
  const step = Math.ceil(monthStarts.length / maxTicks);
  return monthStarts.filter((_, index) => index % step === 0);
};

// 日线标签只显示年月，缩短文字宽度以减少横轴拥挤
const formatDailyTick = value => {
  const [year, month] = String(value ?? "").split("/");
  return year && month ? `${year}/${month.padStart(2, "0")}` : String(value ?? "");
};

export default function VixChart({ data, viewMode, compact = false }) {
  const containerRef = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const margin = compact
    ? { top: 8, right: 8, left: 8, bottom: 8 }
    : { top: 30, right: 20, left: 0, bottom: 30 };
  const isDaily = viewMode === "daily";
  const ticks = useMemo(() => {
    if (!data?.length) {
      return undefined;
    }
    return isDaily ? buildDailyTicks(data, size.width) : buildMinuteTicks(data, size.width);
  }, [data, isDaily, size.width]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return undefined;
    }
    const updateSize = () => {
      const { width, height } = container.getBoundingClientRect();
      setSize(previous =>
        previous.width === width && previous.height === height ? previous : { width, height },
      );
    };

    updateSize();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateSize);
      return () => window.removeEventListener("resize", updateSize);
    }

    const resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(container);

    return () => resizeObserver.disconnect();
  }, []);

  const hasSize = size.width > 0 && size.height > 0;

  return (
    <div ref={containerRef} className="h-full w-full">
      {hasSize && (
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart data={data} margin={margin}>
            {!compact && <CartesianGrid strokeDasharray="3 3" className="opacity-25" />}
            <XAxis
              dataKey={isDaily ? "date" : "minuteOfDay"}
              type={isDaily ? "category" : "number"}
              domain={isDaily ? undefined : [dataMin => dataMin - 5, dataMax => dataMax + 5]}
              ticks={ticks}
              tickFormatter={isDaily ? formatDailyTick : formatMinuteOfDay}
              fontSize={10}
              tickLine={false}
              axisLine={false}
              hide={compact}
              interval={0}
              tickMargin={6}
              height={isDaily ? 30 : 24}
            />
            <YAxis
              fontSize={10}
              tickLine={false}
              axisLine={false}
              hide={compact}
              domain={["dataMin - 1", "dataMax + 1"]}
              tickFormatter={value => `${value}`}
            />
            {!compact && <Tooltip content={<CustomTooltip viewMode={viewMode} />} />}
            <Line
              type="monotone"
              dataKey="volatility"
              stroke="currentColor"
              strokeWidth={2.5}
              dot={<CustomDot data={data} />}
              activeDot={{
                r: 5,
                strokeWidth: 2,
              }}
              connectNulls={false}
            />
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

const CustomDot = props => {
  const { cx, cy, payload, data } = props;
  const validData = data.filter(item => item.volatility !== null);
  const isLatestPoint = validData.length > 0 && payload === validData[validData.length - 1];
  if (isLatestPoint) {
    return (
      <g>
        <Dot cx={cx} cy={cy} r={4} fill={"#60a5fa"} stroke="#1e40af" strokeWidth={2} />
        <circle cx={cx} cy={cy} r={7} fill="none" stroke="#60a5fa" strokeWidth={1} opacity={0.3} />
      </g>
    );
  }
  return null;
};

const CustomTooltip = ({ active, payload, label, viewMode }) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    const timeLabel = viewMode === "daily" ? label : (data.time ?? formatMinuteOfDay(label));
    return (
      <div className="border border-gray-200 dark:border-gray-700 rounded-sm p-0 shadow-xs backdrop-blur-xs">
        <p className="text-xs text-gray-700 dark:text-gray-400">{`隐含波动率: ${payload[0].value}%`}</p>
        <p className="text-xs text-gray-600 dark:text-gray-500">
          {viewMode === "daily" ? `日期: ${label}` : `时间: ${timeLabel}`}
        </p>
        {viewMode === "daily" && data.open && (
          <div className="space-y-1">
            <p className="text-xs text-gray-600 dark:text-gray-500">{`开盘: ${data.open}%`}</p>
            <p className="text-xs text-gray-600 dark:text-gray-500">{`最高: ${data.high}%`}</p>
            <p className="text-xs text-gray-600 dark:text-gray-500">{`最低: ${data.low}%`}</p>
            <p className="text-xs text-gray-600 dark:text-gray-500">{`收盘: ${data.close}%`}</p>
          </div>
        )}
      </div>
    );
  }
  return null;
};
