export type SkillTag = "ux" | "ui" | "ds" | "fe" | "br";

export const skillTagNames: Record<SkillTag, string> = { ux: "User experience", ui: "User interface", ds: "Design systems", fe: "Front-end development", br: "Branding" };

const ORDER: SkillTag[] = ["ux", "ui", "ds", "fe", "br"];

const sources = import.meta.glob<string>("../pages/work/*.astro", {
	query: "?raw",
	import: "default",
	eager: true,
});

const tagsBySlug: Record<string, SkillTag[]> = {};

for (const [path, source] of Object.entries(sources)) {
	const slug = path.split("/").pop()!.replace(/\.astro$/, "");
	const block = source.match(/skills:\s*\[([\s\S]*?)\]/)?.[1] ?? "";
	const found = new Set([...block.matchAll(/tag:\s*"(\w+)"/g)].map((m) => m[1]));
	tagsBySlug[slug] = ORDER.filter((tag) => found.has(tag));
}

export function skillTagsFor(slugOrHref: string): SkillTag[] {
	const slug = slugOrHref.replace(/\/+$/, "").split("/").pop() ?? "";
	return tagsBySlug[slug] ?? [];
}
