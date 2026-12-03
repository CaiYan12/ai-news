import { useId, type KeyboardEvent, type ReactNode } from "react";
import type { ReadingWidgetSettings } from "../shared/types";
import { useAppStore } from "../stores/useAppStore";
import { SettingOptionButton } from "./SettingOptionButton";

function Toggle({ label, checked, onChange, controlsId }: {
	label: string;
	checked: boolean;
	onChange: (checked: boolean) => void;
	controlsId?: string;
}): JSX.Element {
	return (
		<label className="flex min-h-9 cursor-pointer items-center justify-between gap-3 text-sm text-text">
			<span>{label}</span>
			<input
				type="checkbox"
				role="switch"
				aria-controls={controlsId}
				checked={checked}
				onChange={(event) => onChange(event.target.checked)}
				className="peer sr-only"
			/>
			<span
				aria-hidden="true"
				className="flex h-5 w-9 shrink-0 items-center rounded-full border border-border bg-card px-[3px] text-text-secondary transition-colors duration-[160ms] ease-[var(--ease-out)] peer-checked:border-accent peer-checked:bg-accent peer-checked:text-on-accent peer-checked:[&>span]:translate-x-4 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
			>
				<span className="size-3 rounded-full bg-current motion-safe:transition-transform motion-safe:duration-[160ms] motion-safe:ease-[var(--ease-out)]" />
			</span>
		</label>
	);
}

function WidgetSettingsGroup({ label, enabled, onChange, children }: {
	label: string;
	enabled: boolean;
	onChange: (enabled: boolean) => void;
	children: ReactNode;
}): JSX.Element {
	const detailsId = useId();
	return (
		<div className="rounded-card border border-border p-3" role="group" aria-label={`${label}设置`}>
			<Toggle label={label} checked={enabled} onChange={onChange} controlsId={detailsId} />
			<WidgetSettingsCollapse id={detailsId} open={enabled} className="space-y-2 pt-2">
				{children}
			</WidgetSettingsCollapse>
		</div>
	);
}

function WidgetSettingsCollapse({ id, open, className, children }: {
	id: string;
	open: boolean;
	className: string;
	children: ReactNode;
}): JSX.Element {
	return (
		<div id={id} className="widget-settings-collapse" data-open={open} inert={!open} aria-hidden={!open}>
			<div>
				<div className={className}>{children}</div>
			</div>
		</div>
	);
}

function Choices<T extends string>({ label, value, options, onChange }: {
	label: string;
	value: T;
	options: ReadonlyArray<{ value: T; label: string }>;
	onChange: (value: T) => void;
}): JSX.Element {
	const labelId = useId();
	const moveSelection = (event: KeyboardEvent<HTMLDivElement>): void => {
		const { key } = event;
		const backward = key === "ArrowLeft" || key === "ArrowUp";
		if (!backward && key !== "ArrowRight" && key !== "ArrowDown") return;

		const current = options.findIndex((option) => option.value === value);
		const offset = backward ? -1 : 1;
		const next = (current + offset + options.length) % options.length;
		const radio = event.currentTarget.querySelectorAll<HTMLButtonElement>("button")[next];
		event.preventDefault();
		radio?.focus();
		onChange(options[next].value);
	};
	return (
		<div>
			<div id={labelId} className="mb-1 text-xs text-text-secondary">{label}</div>
			<div role="radiogroup" aria-labelledby={labelId} onKeyDown={moveSelection} className="grid grid-cols-2 gap-2">
				{options.map((option) => (
					<SettingOptionButton
						key={option.value}
						role="radio"
						selected={value === option.value}
						aria-checked={value === option.value}
						tabIndex={value === option.value ? 0 : -1}
						className="min-h-8"
						onClick={() => {
							if (value !== option.value) onChange(option.value);
						}}
					>
						{option.label}
					</SettingOptionButton>
				))}
			</div>
		</div>
	);
}

export function ReadingWidgetControls(): JSX.Element {
	const widgetsId = useId();
	const widgets = useAppStore((state) => state.settings.readingWidgets);
	const updateSettings = useAppStore((state) => state.updateSettings);
	const { clock, calendar } = widgets;
	const update = (patch: Partial<ReadingWidgetSettings>): void => {
		updateSettings({ readingWidgets: { ...widgets, ...patch } });
	};
	const updateClock = (patch: Partial<typeof clock>): void => update({ clock: { ...clock, ...patch } });
	const updateCalendar = (patch: Partial<typeof calendar>): void => update({ calendar: { ...calendar, ...patch } });

	return (
		<div>
			<div className="border-e border-transparent pe-3">
				<Toggle label="启用小组件浮窗" checked={widgets.enabled} onChange={(enabled) => update({ enabled })} controlsId={widgetsId} />
			</div>
			<WidgetSettingsCollapse id={widgetsId} open={widgets.enabled} className="space-y-3 pt-3">
				<WidgetSettingsGroup label="本地时钟" enabled={clock.enabled} onChange={(enabled) => updateClock({ enabled })}>
					<Choices
						label="小时制"
						value={clock.hourCycle}
						options={[
							{ value: "12h", label: "12 小时制" },
							{ value: "24h", label: "24 小时制" },
						]}
						onChange={(hourCycle) => updateClock({ hourCycle })}
					/>
					<Toggle label="显示秒数" checked={clock.showSeconds} onChange={(showSeconds) => updateClock({ showSeconds })} />
					<Toggle label="显示地区与 UTC 偏移" checked={clock.showZone} onChange={(showZone) => updateClock({ showZone })} />
				</WidgetSettingsGroup>
				<WidgetSettingsGroup label="期号日历" enabled={calendar.enabled} onChange={(enabled) => updateCalendar({ enabled })}>
					<Choices
						label="每周起始日"
						value={calendar.weekStartsOn}
						options={[
							{ value: "monday", label: "周一" },
							{ value: "sunday", label: "周日" },
						]}
						onChange={(weekStartsOn) => updateCalendar({ weekStartsOn })}
					/>
					<Choices
						label="初始月份"
						value={calendar.initialMonth}
						options={[
							{ value: "device", label: "设备当前月" },
							{ value: "issue", label: "当前期号所在月" },
						]}
						onChange={(initialMonth) => updateCalendar({ initialMonth })}
					/>
				</WidgetSettingsGroup>
			</WidgetSettingsCollapse>
		</div>
	);
}
