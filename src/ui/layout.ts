import type { GeoLocation, AppContext } from "../types.js";
import { navigate, reroute } from "./router.js";
import { bindInstallPrompt } from "../services/pwa.js";
import { openObservationsModal } from "./observations.js";
import { isSocialInAppBrowser } from "../services/browser.js";
import {
  getSavedLocation,
  isLocationConfirmed,
} from "../services/geolocation.js";
import { stripSkyLink } from "../services/deep-link.js";
import { formatWhen, viewTime, viewZone } from "../services/sky-time.js";
import { t } from "../i18n/translations.js";

let currentCtx: AppContext | null = null;

const SHARE_URL = "https://sky.incitat.io/about";
const DESK_EMAIL = "desk@incitat.io";

function getShareText(): string {
  return t("layout.shareText");
}

function getShareCopy(): string {
  return `${getShareText()}\n${SHARE_URL}`;
}

function getFeedbackMailto(): string {
  return buildMailto(t("layout.feedbackSubject"), t("layout.feedbackBody"));
}

function getSupportMailto(): string {
  return buildMailto(t("layout.supportSubject"), t("layout.supportBody"));
}

function getFacebookShareUrl(): string {
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(SHARE_URL)}&quote=${encodeURIComponent(getShareText())}`;
}

function getSmsShareUrl(): string {
  return `sms:?&body=${encodeURIComponent(getShareCopy())}`;
}

/* ── Seba hieroglyph SVG (animated gold shimmer) ──── */
export const SEBA_SVG = `<svg class="seba-logo" viewBox="0 0 100 100" width="38" height="38" aria-hidden="true">
  <defs>
    <linearGradient id="seba-grad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#c5a44e">
        <animate attributeName="stop-color" values="#c5a44e;#f5e6a3;#c5a44e" dur="4s" repeatCount="indefinite"/>
      </stop>
      <stop offset="50%" stop-color="#f5e6a3">
        <animate attributeName="stop-color" values="#f5e6a3;#d4af37;#f5e6a3" dur="4s" repeatCount="indefinite"/>
      </stop>
      <stop offset="100%" stop-color="#d4af37">
        <animate attributeName="stop-color" values="#d4af37;#f5e6a3;#d4af37" dur="4s" repeatCount="indefinite"/>
      </stop>
    </linearGradient>
  </defs>
  <g transform="translate(50,50)" fill="url(#seba-grad)">
    <circle r="4.5"/>
    <path d="M0,-7Q-3.5,-22 0,-44Q3.5,-22 0,-7Z"/>
    <path d="M0,-7Q-3.5,-22 0,-44Q3.5,-22 0,-7Z" transform="rotate(72)"/>
    <path d="M0,-7Q-3.5,-22 0,-44Q3.5,-22 0,-7Z" transform="rotate(144)"/>
    <path d="M0,-7Q-3.5,-22 0,-44Q3.5,-22 0,-7Z" transform="rotate(216)"/>
    <path d="M0,-7Q-3.5,-22 0,-44Q3.5,-22 0,-7Z" transform="rotate(288)"/>
  </g>
</svg>`;

/* ── SVG nav icons ───────────────────────────────────── */
const NAV_ITEMS = [
  {
    hash: "#/",
    labelKey: "nav.tonight",
    icon: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 1l2.5 7.5h7.9l-6.4 4.6 2.4 7.5-6.4-4.7-6.4 4.7 2.4-7.5L2 8.5h7.9z"/></svg>`,
  },
  {
    hash: "#/search",
    labelKey: "nav.search",
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.5" y2="16.5"/></svg>`,
  },
  {
    hash: "#/sources",
    labelKey: "nav.settings",
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="6" x2="20" y2="6"/><line x1="7" y1="12" x2="17" y2="12"/><line x1="10" y1="18" x2="14" y2="18"/></svg>`,
  },
  {
    // Replaces Location, which was a rarely-used transactional screen holding
    // a top-level slot while the app's entire documentation had no route at
    // all except a gear menu most people never open. Location is still one
    // tap away via the header pill, which shows the current coordinates and
    // is therefore where someone looks for it anyway.
    hash: "#/about",
    labelKey: "about.title",
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`,
  },
  {
    hash: "#/account",
    labelKey: "nav.account",
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M5 21c0-4 3-7 7-7s7 3 7 7"/></svg>`,
  },
];

export function renderHeader(container: HTMLElement, ctx: AppContext): void {
  currentCtx = ctx;
  const header = document.createElement("header");
  header.className = "header";

  const logoContainer = document.createElement("div");
  logoContainer.className = "logo-container";
  logoContainer.innerHTML = `${SEBA_SVG}<span class="logo-text" role="heading" aria-level="1">${t("layout.appName")}</span>`;

  // A real <button>, not a clickable <span>: this is now the only route to
  // the Location screen, so it has to be reachable by keyboard and announced
  // as a control rather than as decorative text.
  const loc = document.createElement("button");
  loc.type = "button";
  // An unconfirmed location is the labelled Sydney default, not the user's. Since
  // every altitude, direction and visible-object list on screen is computed
  // from it, saying so plainly matters more than looking tidy — a viewer in
  // Australia silently given a +51° sky sees entirely the wrong stars.
  const confirmed = isLocationConfirmed();
  loc.className = confirmed ? "location-pill" : "location-pill is-unconfirmed";
  loc.textContent = confirmed
    ? formatLocation(ctx.location)
    : t("layout.locationDefault", { place: t("layout.defaultPlace") });
  // The accessible name must start with the visible text (WCAG 2.5.3, so a
  // voice-control user can say what they see); the explanation follows it.
  loc.setAttribute(
    "aria-label",
    `${loc.textContent}. ${confirmed ? t("layout.changeLocation") : t("layout.locationUnknownAria")}`,
  );
  loc.addEventListener("click", () => navigate("#/location"));

  const actions = document.createElement("div");
  actions.className = "header-actions";
  actions.appendChild(loc);
  actions.appendChild(renderStuffMenu());

  header.appendChild(logoContainer);
  header.appendChild(actions);
  container.insertBefore(header, container.firstChild);
  container.insertBefore(renderInstallPrompt(), header.nextSibling);
  // Every page computed for a linked place or time says so, with a way back.
  if (ctx.at || ctx.linkedLocation) {
    container.insertBefore(renderLinkedSkyBar(ctx), header.nextSibling);
  }
  if (isSocialInAppBrowser()) {
    container.insertBefore(renderInAppBrowserNotice(), header.nextSibling);
  }
}

/** "Viewing <place> at <time> (link) · Use my sky now", on every page while
 *  a deep link sets the place or time. */
function renderLinkedSkyBar(ctx: AppContext): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "linked-sky-bar";
  bar.setAttribute("role", "status");
  const text = document.createElement("span");
  text.textContent = t("tonight.linkedSky", {
    when: formatWhen(viewTime(ctx), viewZone(ctx)),
    lat: ctx.location.lat.toFixed(2),
    lon: ctx.location.lon.toFixed(2),
  });
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "btn btn-ghost linked-sky-reset";
  reset.textContent = t("tonight.linkedSkyReset");
  reset.addEventListener("click", () => {
    ctx.at = null;
    ctx.atZone = null;
    if (ctx.linkedLocation) {
      ctx.location = getSavedLocation() ?? ctx.location;
      ctx.linkedLocation = false;
    }
    history.replaceState(history.state, "", stripSkyLink(window.location.href));
    reroute();
  });
  bar.appendChild(text);
  bar.appendChild(reset);
  return bar;
}

function renderInstallPrompt(): HTMLElement {
  const prompt = document.createElement("div");
  prompt.className = "install-prompt";
  prompt.hidden = true;
  prompt.innerHTML = `
    <div class="install-prompt-copy">
      <strong>${t("layout.installHeading")}</strong>
      <span>${t("layout.installTagline")}</span>
    </div>
    <div class="install-prompt-actions">
      <button type="button" class="install-prompt-dismiss">${t("layout.installDismiss")}</button>
      <button type="button" class="install-prompt-action">${t("layout.installAction")}</button>
    </div>
  `;
  const install = prompt.querySelector<HTMLButtonElement>(
    ".install-prompt-action",
  );
  const dismiss = prompt.querySelector<HTMLButtonElement>(
    ".install-prompt-dismiss",
  );
  if (install && dismiss) {
    bindInstallPrompt(prompt, install, dismiss);
  }

  return prompt;
}

function renderInAppBrowserNotice(): HTMLElement {
  const notice = document.createElement("div");
  notice.className = "browser-notice";
  notice.innerHTML = `
    <div class="browser-notice-copy">
      <strong>${t("layout.browserNoticeHeading")}</strong>
      <span>${t("layout.browserNoticeBody")}</span>
    </div>
    <div class="browser-notice-actions">
      <button type="button" data-open-browser>${t("layout.browserNoticeOpen")}</button>
      <button type="button" data-copy-link>${t("layout.copyLink")}</button>
    </div>
  `;

  const open = notice.querySelector<HTMLButtonElement>("[data-open-browser]");
  const copy = notice.querySelector<HTMLButtonElement>("[data-copy-link]");
  open?.addEventListener("click", () => {
    window.open(window.location.href, "_blank", "noopener,noreferrer");
  });
  copy?.addEventListener("click", () => {
    void navigator.clipboard
      ?.writeText(window.location.href)
      .then(() => {
        copy.textContent = t("layout.copied");
      })
      .catch(() => {
        copy.textContent = t("layout.useMenuBrowser");
      });
  });
  return notice;
}

/**
 * Keep --nav-h equal to the bottom bar's real height (home-indicator inset
 * and the user's text size included), so #app's bottom padding always lets
 * the last line of a page scroll clear of the bar. On wide screens the nav
 * is a side rail and the variable is dropped back to the CSS default.
 */
function trackNavHeight(nav: HTMLElement): () => void {
  const root = document.documentElement;
  let current = "";
  const apply = (): void => {
    const r = nav.getBoundingClientRect();
    // Wide screens turn the bar into a side rail (flex column, styles.css).
    const isBottomBar = getComputedStyle(nav).flexDirection !== "column";
    const next = isBottomBar && r.height > 0 ? `${Math.ceil(r.height)}px` : "";
    if (next === current) return;
    current = next;
    if (next) root.style.setProperty("--nav-h", next);
    else root.style.removeProperty("--nav-h");
  };
  // Write in a later task, never inside the observer callback: changing
  // layout there trips WebKit's "ResizeObserver loop" error. (Not
  // requestAnimationFrame, which never fires in a background tab.)
  let queued = false;
  const schedule = (): void => {
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      apply();
    }, 0);
  };
  // border-box: the home-indicator inset is padding, which a content-box
  // observer would miss.
  if (typeof ResizeObserver !== "undefined")
    new ResizeObserver(schedule).observe(nav, { box: "border-box" });
  window.addEventListener("resize", schedule);
  return apply;
}

/** Re-measures the nav; set once the bar exists. */
let measureNav: (() => void) | null = null;

export function renderNav(active: string): void {
  let nav = document.querySelector(".nav") as HTMLElement | null;
  if (!nav) {
    nav = document.createElement("nav");
    nav.className = "nav";
    nav.setAttribute("aria-label", t("nav.mainLabel"));
    document.body.appendChild(nav);

    // Single delegated click handler — all nav links route through navigate()
    nav.addEventListener("click", (e) => {
      const link = (e.target as HTMLElement).closest("a");
      if (!link) return;
      const href = link.getAttribute("href");
      if (!href) return;
      e.preventDefault();
      navigate(href);
    });
    measureNav = trackNavHeight(nav);
  }
  nav.innerHTML = NAV_ITEMS.map(
    (item) =>
      `<a href="${item.hash}" class="${active === item.hash ? "active" : ""}"${active === item.hash ? ' aria-current="page"' : ""}>
        <span class="nav-icon">${item.icon}</span>
        <span class="nav-label">${t(item.labelKey)}</span>
      </a>`,
  ).join("");
  // Measure with the links in place. The observer alone isn't enough: it
  // only reports once the page is shown, so a tab opened in the background
  // would keep the empty bar's height.
  measureNav?.();
}

function renderStuffMenu(): HTMLElement {
  const menu = document.createElement("details");
  menu.className = "stuff-menu";

  const summary = document.createElement("summary");
  summary.className = "stuff-toggle";
  summary.setAttribute("aria-label", t("layout.stuffMenuAriaLabel"));
  summary.innerHTML = `
    <span class="stuff-toggle-icon" aria-hidden="true">${gearIcon()}</span>
    <span class="stuff-toggle-label">${t("stuff.toggleLabel")}</span>
  `;
  menu.appendChild(summary);

  // The bottom nav already has a Settings tab one tap away, so the Stuff
  // menu doesn't need to repeat it — a second path to the same place is
  // exactly the kind of ambiguity ("which one do I use?") we're trying to
  // remove. Likewise, on devices with the Web Share API, the native share
  // sheet already covers Facebook/Instagram/SMS/etc. and does it better
  // (more targets, OS-native UI) — showing four manual deep-link buttons
  // next to it is pure redundant clutter, so those only appear as a
  // fallback where there's no native share to defer to.
  const hasNativeShare = typeof navigator.share === "function";
  const shareButtonsHTML = hasNativeShare
    ? `<button type="button" data-native-share>${t("stuff.share")}</button>
       <button type="button" data-copy-share>${t("layout.copyLink")}</button>`
    : `<button type="button" data-native-share>${t("stuff.share")}</button>
       <a href="${getFacebookShareUrl()}" target="_blank" rel="noopener">${t("layout.facebook")}</a>
       <button type="button" data-instagram-share>${t("layout.instagram")}</button>
       <a href="${getSmsShareUrl()}">${t("layout.text")}</a>
       <button type="button" data-copy-share>${t("layout.copyLink")}</button>`;

  const panel = document.createElement("div");
  panel.className = "stuff-panel";
  panel.innerHTML = `
    <div class="stuff-panel-title">${t("stuff.panelTitle")}</div>
    <nav class="stuff-list" aria-label="${t("stuff.panelTitle")}">
      <a href="#/about" data-stuff-nav>${infoIcon()}<span>${t("about.title")}</span></a>
      <button type="button" data-observations class="stuff-action">${journalIcon()}<span>${t("observations.title")}</span></button>
      <div class="stuff-social">
        <div class="stuff-social-label">${shareIcon()}<span>${t("stuff.beSocial")}</span></div>
        <div class="stuff-social-grid">
          ${shareButtonsHTML}
        </div>
      </div>
      <a href="${getFeedbackMailto()}">${mailIcon()}<span>${t("stuff.feedback")}</span></a>
      <a href="${getSupportMailto()}">${supportIcon()}<span>${t("stuff.support")}</span></a>
    </nav>
    <div class="stuff-status" aria-live="polite"></div>
  `;
  menu.appendChild(panel);

  const status = panel.querySelector(".stuff-status") as HTMLElement | null;

  panel
    .querySelectorAll<HTMLAnchorElement>("[data-stuff-nav]")
    .forEach((link) => {
      link.addEventListener("click", (event) => {
        const href = link.getAttribute("href");
        if (!href) return;
        event.preventDefault();
        menu.removeAttribute("open");
        navigate(href);
      });
    });

  panel
    .querySelector<HTMLButtonElement>("[data-native-share]")
    ?.addEventListener("click", async () => {
      if (typeof navigator.share === "function") {
        try {
          await navigator.share({
            title: t("layout.appName"),
            text: getShareText(),
            url: SHARE_URL,
          });
          menu.removeAttribute("open");
        } catch (error: unknown) {
          if (!isAbortError(error)) {
            await copyShare(status, t("layout.shareTextCopied"));
          }
        }
        return;
      }

      await copyShare(status, t("layout.shareTextCopied"));
    });

  panel
    .querySelector<HTMLButtonElement>("[data-copy-share]")
    ?.addEventListener("click", async () => {
      await copyShare(status, t("layout.shareTextCopied"));
    });

  panel
    .querySelector<HTMLButtonElement>("[data-observations]")
    ?.addEventListener("click", () => {
      menu.removeAttribute("open");
      if (currentCtx) openObservationsModal(currentCtx);
    });

  panel
    .querySelector<HTMLButtonElement>("[data-instagram-share]")
    ?.addEventListener("click", async () => {
      await copyShare(status, t("layout.copiedForInstagram"));
      window.open(
        "https://www.instagram.com/",
        "_blank",
        "noopener,noreferrer",
      );
    });

  panel
    .querySelectorAll<HTMLAnchorElement>("a:not([data-stuff-nav])")
    .forEach((link) => {
      link.addEventListener("click", () => menu.removeAttribute("open"));
    });

  return menu;
}

function buildMailto(subject: string, body: string): string {
  return `mailto:${DESK_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

async function copyShare(
  status: HTMLElement | null,
  successMessage: string,
): Promise<void> {
  const copied = await writeClipboard(getShareCopy());
  setStuffStatus(status, copied ? successMessage : t("layout.copyUnavailable"));
}

async function writeClipboard(text: string): Promise<boolean> {
  if (window.isSecureContext && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return fallbackCopy(text);
    }
  }

  return fallbackCopy(text);
}

function fallbackCopy(text: string): boolean {
  const input = document.createElement("textarea");
  input.value = text;
  input.setAttribute("readonly", "true");
  input.style.position = "fixed";
  input.style.left = "-9999px";
  document.body.appendChild(input);
  input.select();
  const copied = document.execCommand("copy");
  input.remove();
  return copied;
}

function setStuffStatus(status: HTMLElement | null, message: string): void {
  if (!status) return;
  status.textContent = message;
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

function gearIcon(): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6V21a2 2 0 1 1-4 0v-.2a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1A2 2 0 1 1 4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H3a2 2 0 1 1 0-4h.2a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.4 7A2 2 0 1 1 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.6V3a2 2 0 1 1 4 0v.2a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1A2 2 0 1 1 19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2a2 2 0 1 1 0 4H21a1.7 1.7 0 0 0-1.6 1Z"/></svg>`;
}

function infoIcon(): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`;
}

function shareIcon(): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4"/><path d="m8.6 13.5 6.8 4"/></svg>`;
}

function mailIcon(): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>`;
}

function supportIcon(): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14a8 8 0 0 1 16 0"/><path d="M18 19c0 1.1-.9 2-2 2h-3"/><path d="M4 14v3a2 2 0 0 0 2 2h1v-7H6a2 2 0 0 0-2 2Z"/><path d="M20 14v3a2 2 0 0 1-2 2h-1v-7h1a2 2 0 0 1 2 2Z"/></svg>`;
}

function journalIcon(): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2Z"/><path d="M18 2v18"/><path d="M8 7h6"/><path d="M8 11h6"/><path d="M8 15h4"/></svg>`;
}

function formatLocation(loc: GeoLocation): string {
  const lat = Math.abs(loc.lat).toFixed(2) + (loc.lat >= 0 ? "°N" : "°S");
  const lon = Math.abs(loc.lon).toFixed(2) + (loc.lon >= 0 ? "°E" : "°W");
  return `${lat}, ${lon}`;
}
