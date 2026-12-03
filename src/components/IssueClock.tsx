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

export function useIssueClock(expanded: boolean) {
	const [now, setNow] = useState(Date.now);

	useLayoutEffect(() => {
		if (!expanded) return;
		let timer: number | undefined;
		const update = (): void => {
			window.clearTimeout(timer);
			if (document.visibilityState !== "visible") return;
			const current = Date.now();
			setNow(current);
			// 每次按真实时间对下一整秒，标签页恢复后也不会补跑旧的秒数。
			timer = window.setTimeout(update, 1000 - (current % 1000));
		};
		update();
		document.addEventListener("visibilitychange", update);
		window.addEventListener("pageshow", update);
		return () => {
			window.clearTimeout(timer);
			document.removeEventListener("visibilitychange", update);
			window.removeEventListener("pageshow", update);
		};
	}, [expanded]);

	const instant = new Date(now);
	return { ...localTime(instant), dateTime: instant.toISOString() };
}

type ClockReading = ReturnType<typeof useIssueClock>;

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
