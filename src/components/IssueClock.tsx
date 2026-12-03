import { useLayoutEffect, useState } from "react";
import type { ReadingWidgetSettings } from "../shared/types";
import "../styles/issue-clock.css";

type ClockSettings = ReadingWidgetSettings["clock"];
type HourCycle = ClockSettings["hourCycle"];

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

function localTime(now: Date, hourCycle: HourCycle) {
	const hour = now.getHours();
	const twelveHour = hourCycle === "12h";
	const offset = -now.getTimezoneOffset();
	const offsetHours = Math.floor(Math.abs(offset) / 60);
	const offsetMinutes = Math.abs(offset) % 60;
	return {
		hours: twoDigits(twelveHour ? hour % 12 || 12 : hour),
		minutes: twoDigits(now.getMinutes()),
		seconds: twoDigits(now.getSeconds()),
		period: twelveHour ? (hour < 12 ? "AM" : "PM") : null,
		offset: `UTC${offset < 0 ? "-" : "+"}${offsetHours}${offsetMinutes ? `:${twoDigits(offsetMinutes)}` : ""}`,
		region: deviceRegion(),
	};
}

export function useIssueClock(mode: "expanded" | "mini" | "paused", hourCycle: HourCycle, showSeconds: boolean) {
	const [now, setNow] = useState(Date.now);

	useLayoutEffect(() => {
		if (mode === "paused") return;
		const interval = mode === "expanded" && showSeconds ? 1_000 : 60_000;
		let timer: number | undefined;
		const update = (): void => {
			window.clearTimeout(timer);
			if (document.visibilityState !== "visible") return;
			const current = Date.now();
			setNow(current);
			// 按可见的最小时间单位更新，恢复可见时直接读取当前时间。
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
	}, [mode, showSeconds]);

	const instant = new Date(now);
	return { ...localTime(instant, hourCycle), dateTime: instant.toISOString() };
}

type ClockReading = ReturnType<typeof useIssueClock>;

export function IssueClockMini({ hourCycle }: { hourCycle: HourCycle }): JSX.Element {
	const { hours, minutes, period, dateTime } = useIssueClock("mini", hourCycle, false);
	return (
		<time className="issue-clock-mini" dateTime={dateTime}>
			{hours}:{minutes}{period && <span className="sr-only"> {period}</span>}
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

export function IssueClock({ reading, settings }: { reading: ClockReading; settings: ClockSettings }): JSX.Element {
	const { hours, minutes, seconds, period, offset, region, dateTime } = reading;
	const time = `${hours}:${minutes}${settings.showSeconds ? `:${seconds}` : ""}`;
	const spokenTime = [settings.showZone && region, settings.showZone && offset, time, period].filter(Boolean).join(" ");
	return (
		<section className="issue-clock" aria-label="时间">
			<time className="sr-only" dateTime={dateTime}>
				{spokenTime}
			</time>
			<div className="issue-clock-face" data-stacked={Boolean(period && settings.showSeconds)} aria-hidden="true">
				<span className="issue-clock-main">{hours} : {minutes}</span>
				{(period || settings.showSeconds) && (
					<div className="issue-clock-right">
						{period && (
							<span className="issue-clock-pair issue-clock-period">
								<span>{period[0]}</span>
								<span>{period[1]}</span>
							</span>
						)}
						{settings.showSeconds && (
							<span className="issue-clock-pair issue-clock-seconds">
								<span>{seconds[0]}</span>
								<span>{seconds[1]}</span>
							</span>
						)}
					</div>
				)}
			</div>
		</section>
	);
}
