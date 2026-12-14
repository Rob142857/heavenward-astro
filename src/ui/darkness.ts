import type { AppContext } from "../types.js";
import { t } from "../i18n/translations.js";
import { BORTLE_CLASSES, bortleFromSqm, bortleLabel, sqmFromArtificial } from "../engine/bortle.ts";
import { DARKNESS_SOURCE, lookupArtificial, type DarknessLookup } from "../services/darkness.ts";

/**
 * "How dark is this spot": the Bortle class on the main screen. A hover/long-press tooltip gives one line,
 * a tap opens the table of all nine classes with this spot's row marked. The class is shown only when real
 * atlas data answers; with no data nothing is drawn (never a guess).
 */
export async function renderDarkness(
  slot: HTMLElement,
  ctx: AppContext,
  lookup: DarknessLookup = lookupArtificial,
  isCurrent: () => boolean = () => true,
): Promise<void> {
  slot.hidden = true;
  slot.textContent = "";
  let artificial: number | null = null;
  try {
    artificial = await lookup(ctx.location.lat, ctx.location.lon);
  } catch {
    artificial = null;
  }
  if (artificial === null || !isCurrent()) return;
  const sqm = sqmFromArtificial(artificial);
  const cls = bortleFromSqm(sqm);
  const label = bortleLabel(cls);

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "darkness-chip";
  btn.setAttribute("aria-haspopup", "dialog");
  btn.title = t("darkness.tip");
  btn.innerHTML = `<span class="darkness-k">${t("darkness.label")}</span> <strong>${t("darkness.class", { class: label })}</strong> <span class="darkness-est">${t("darkness.estimated")}</span> <span class="darkness-i" aria-hidden="true">ⓘ</span>`;
  btn.setAttribute("aria-label", `${t("darkness.label")}: ${t("darkness.class", { class: label })}. ${t("darkness.tip")}`);
  btn.addEventListener("click", () => openDarknessTable(cls.n, sqm, btn));
  slot.appendChild(btn);
  slot.hidden = false;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function openDarknessTable(current: number, sqm: number, opener?: HTMLElement): void {
  const backdrop = document.createElement("div");
  backdrop.className = "obs-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-labelledby", "darkness-title");
  const rows = BORTLE_CLASSES.map((c) => {
    const here = c.n === current;
    return `<tr${here ? ' class="darkness-here" aria-current="true"' : ""}>
      <th scope="row">${c.n}${here ? ` <span class="darkness-you">${t("darkness.you")}</span>` : ""}</th>
      <td><strong>${esc(c.name)}</strong><br><span class="darkness-sees">${esc(c.sees)}</span><span class="darkness-meta">${t("darkness.colSqm")}: ${esc(c.sqm ?? "not given")} · ${t("darkness.colNelm")}: ${esc(c.nelm)}</span></td>
      <td class="dk-wide">${esc(c.sqm ?? "not given")}</td>
      <td class="dk-wide">${esc(c.nelm)}</td></tr>`;
  }).join("");
  backdrop.innerHTML = `<div class="obs-modal darkness-modal">
    <header class="obs-modal-head"><h3 id="darkness-title">${t("darkness.title")}</h3>
      <button type="button" class="obs-close" aria-label="${t("observations.close")}">×</button></header>
    <div class="obs-modal-body">
      <p class="darkness-intro">${t("darkness.intro")}</p>
      <p class="darkness-mine">${t("darkness.yours", { sqm: sqm.toFixed(2) })}</p>
      <div class="darkness-scroll"><table class="darkness-table">
        <thead><tr><th scope="col">${t("darkness.colClass")}</th><th scope="col">${t("darkness.colSees")}</th><th scope="col" class="dk-wide">${t("darkness.colSqm")}</th><th scope="col" class="dk-wide">${t("darkness.colNelm")}</th></tr></thead>
        <tbody>${rows}</tbody></table></div>
      <p class="darkness-source">${t("darkness.source", { name: DARKNESS_SOURCE.name })}</p>
      <p class="darkness-source">${t("darkness.credit", { licence: DARKNESS_SOURCE.licence })}</p>
    </div></div>`;
  document.body.appendChild(backdrop);
  const close = () => {
    backdrop.remove();
    document.removeEventListener("keydown", onKey);
    opener?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
  };
  document.addEventListener("keydown", onKey);
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) close();
  });
  const x = backdrop.querySelector<HTMLButtonElement>(".obs-close")!;
  x.addEventListener("click", close);
  x.focus();
}
