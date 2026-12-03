import { useLayoutEffect, useState } from "react";
import "../styles/issue-clock.css";

const UTC_ZONES = new Set(["UTC", "GMT", "Etc/UTC", "Etc/GMT", "+00:00", "-00:00"]);

function deviceRegion(): string {
	const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	if (UTC_ZONES.has(zone)) return "UTC";
	const [area, ...parts] = zone?.split("/") ?? [];
	const city = parts.at(-1);
	if (!city || area === "Etc" || area === "SystemV") return "LOCAL";
	return city.replaceAll("_", " ").toUpperCase();
}

function twoDigits(value: number): string {
	return String(value).padStart(2, "0");
}

function localTime(now: Date) {
	const hour = now.getHours();
	const offset = -now.getTimezoneOffset();
	const offsetHours = Math.floor(Math.abs(offset) / 60);
	const offsetMinutes = Math.abs(offset) % 60;
	return {
		hours: twoDigits(hour % 12 || 12),
		minutes: twoDigits(now.getMinutes()),
		seconds: twoDigits(now.getSeconds()),
		period: hour < 12 ? "AM" : "PM",
		offset: `UTC${offset < 0 ? "-" : "+"}${offsetHours}${offsetMinutes ? `:${twoDigits(offsetMinutes)}` : ""}`,
		region: deviceRegion(),
	};
}

export function useIssueClock(mode: "expanded" | "mini" | "paused") {
	const [now, setNow] = useState(Date.now);

	useLayoutEffect(() => {
		if (mode === "paused") return;
		const interval = mode === "mini" ? 60_000 : 1_000;
		let timer: number | undefined;
		const update = (): void => {
			window.clearTimeout(timer);
			if (document.visibilityState !== "visible") return;
			const current = Date.now();
			setNow(current);
			// 展开时对齐整秒，迷你模式对齐整分钟，恢复可见时直接读取当前时间。
			timer = window.setTimeout(update, interval - (current % interval));
		};
		update();
		document.addEventListener("visibilitychange", update);
		window.addEventListener("pageshow", update);
		return () => {
			window.clearTimeout(timer);
			document.removeEventListener("visibilitychange", update);
			window.removeEventListener("pageshow", update);
		};
	}, [mode]);

	const instant = new Date(now);
	return { ...localTime(instant), dateTime: instant.toISOString() };
}

type ClockReading = ReturnType<typeof useIssueClock>;

export function IssueClockMini(): JSX.Element {
	const { hours, minutes, period, dateTime } = useIssueClock("mini");
	return (
		<time className="issue-clock-mini" dateTime={dateTime}>
			{hours}:{minutes}<span className="sr-only"> {period}</span>
		</time>
	);
}

export function IssueClockHeader({ region, offset }: Pick<ClockReading, "region" | "offset">): JSX.Element {
	return (
		<div className="issue-clock-header" aria-hidden="true">
			<span className="issue-clock-dot" />
			<span className="issue-clock-region" title={region}>
				{region}
			</span>
			<span className="issue-clock-offset">{offset}</span>
		</div>
	);
}

export function IssueClock({ reading }: { reading: ClockReading }): JSX.Element {
	const { hours, minutes, seconds, period, offset, region, dateTime } = reading;
	return (
		<section className="issue-clock" aria-label="时间">
			<time className="sr-only" dateTime={dateTime}>
				{region} {offset} {hours}:{minutes}:{seconds} {period}
			</time>
			<div className="issue-clock-face" aria-hidden="true">
				<span className="issue-clock-main">{hours} : {minutes}</span>
				<div className="issue-clock-right">
					<span className="issue-clock-pair issue-clock-period">
						<span>{period[0]}</span>
						<span>{period[1]}</span>
					</span>
					<span className="issue-clock-pair issue-clock-seconds">
						<span>{seconds[0]}</span>
						<span>{seconds[1]}</span>
					</span>
				</div>
			</div>
		</section>
	);
}
