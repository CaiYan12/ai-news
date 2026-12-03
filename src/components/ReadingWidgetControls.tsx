import { useId } from "react";
import type { ReadingWidgetSettings } from "../shared/types";
import { useAppStore } from "../stores/useAppStore";

function Toggle({ label, checked, onChange }: {
	label: string;
	checked: boolean;
	onChange: (checked: boolean) => void;
}): JSX.Element {
	return (
		<label className="flex min-h-9 cursor-pointer items-center justify-between gap-3 text-sm text-text">
			<span>{label}</span>
			<input
				type="checkbox"
				role="switch"
				checked={checked}
				onChange={(event) => onChange(event.target.checked)}
				className="peer sr-only"
			/>
			<span
				aria-hidden="true"
				className="flex h-5 w-9 shrink-0 items-center rounded-full border border-border bg-card px-[3px] text-text-secondary peer-checked:justify-end peer-checked:border-accent peer-checked:bg-accent peer-checked:text-on-accent peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
			>
				<span className="size-3 rounded-full bg-current" />
			</span>
		</label>
	);
}

function Choices<T extends string>({ label, value, options, onChange }: {
	label: string;
	value: T;
	options: ReadonlyArray<{ value: T; label: string }>;
	onChange: (value: T) => void;
}): JSX.Element {
	const name = useId();
	return (
		<fieldset className="min-w-0">
			<legend className="mb-1 text-xs text-text-secondary">{label}</legend>
			<div className="grid grid-cols-2 gap-2">
				{options.map((option) => (
					<label key={option.value} className="relative cursor-pointer">
						<input
							type="radio"
							name={name}
							value={option.value}
							checked={value === option.value}
							onChange={() => onChange(option.value)}
							className="peer sr-only"
						/>
						<span className="grid min-h-8 place-items-center rounded-card border border-border bg-card px-2 py-1 text-center text-xs text-text hover:bg-chip peer-checked:border-accent peer-checked:bg-accent peer-checked:text-on-accent peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
							{option.label}
						</span>
					</label>
				))}
			</div>
		</fieldset>
	);
}

export function ReadingWidgetControls(): JSX.Element {
	const widgets = useAppStore((state) => state.settings.readingWidgets);
	const updateSettings = useAppStore((state) => state.updateSettings);
	const { clock, calendar } = widgets;
	const update = (patch: Partial<ReadingWidgetSettings>): void => {
		updateSettings({ readingWidgets: { ...widgets, ...patch } });
	};
	const updateClock = (patch: Partial<typeof clock>): void => update({ clock: { ...clock, ...patch } });
	const updateCalendar = (patch: Partial<typeof calendar>): void => update({ calendar: { ...calendar, ...patch } });

	return (
		<div className="space-y-3">
			<div className="border-e border-transparent pe-3">
				<Toggle label="启用小组件浮窗" checked={widgets.enabled} onChange={(enabled) => update({ enabled })} />
			</div>
			<div className="space-y-2 rounded-card border border-border p-3" role="group" aria-label="本地时钟设置">
				<Toggle label="本地时钟" checked={clock.enabled} onChange={(enabled) => updateClock({ enabled })} />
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
			</div>
			<div className="space-y-2 rounded-card border border-border p-3" role="group" aria-label="期号日历设置">
				<Toggle label="期号日历" checked={calendar.enabled} onChange={(enabled) => updateCalendar({ enabled })} />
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
			</div>
		</div>
	);
}
