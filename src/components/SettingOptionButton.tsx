import type { ComponentPropsWithoutRef } from "react";

export function SettingOptionButton({
	selected,
	className = "",
	...props
}: ComponentPropsWithoutRef<"button"> & { selected: boolean }): JSX.Element {
	return (
		<button
			{...props}
			type="button"
			className={`rounded-card border px-2.5 py-1 text-xs transition-colors ${
				selected
					? "border-accent bg-accent text-on-accent"
					: "border-border bg-card text-text-secondary hover:bg-chip"
			} ${className}`}
		/>
	);
}
