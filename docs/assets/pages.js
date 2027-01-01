const LIVE_URL = "https://gravelday.duckdns.org/";
const $ = (id) => document.getElementById(id);
const check = $("check"),
  launch = $("launch"),
  play = $("play");
let countdown;
function cancel() {
  clearInterval(countdown);
  countdown = undefined;
  launch.textContent = "Auto-launch in 5s";
  launch.setAttribute("aria-pressed", "false");
}
launch.onclick = () => {
  if (countdown !== undefined) return cancel();
  let left = 5;
  launch.setAttribute("aria-pressed", "true");
  launch.textContent = "Cancel launch · 5s";
  countdown = setInterval(() => {
    if (--left <= 0) {
      cancel();
      location.assign(LIVE_URL);
    } else launch.textContent = "Cancel launch · " + left + "s";
  }, 1000);
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) cancel();
});
window.addEventListener("pagehide", cancel);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") cancel();
});
document.addEventListener("click", (e) => {
  if (!launch.contains(e.target)) cancel();
});
// A decoded game icon proves a usable response even without cross-origin fetch headers.
function probe() {
  return new Promise((resolve) => {
    const img = new Image();
    const finish = (ok) => {
      clearTimeout(timer);
      img.onload = img.onerror = null;
      img.removeAttribute("src");
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 4500);
    img.onload = () => finish(img.naturalWidth > 0);
    img.onerror = () => finish(false);
    img.src = LIVE_URL + "icon.svg?ping=" + Date.now();
  });
}
async function checkServer() {
  if (check.disabled) return;
  cancel();
  check.disabled = true;
  launch.hidden = true;
  document.body.dataset.state = "checking";
  $("status").textContent = "Checking server…";
  const start = performance.now();
  const simulated =
    new URLSearchParams(location.search).get("simulate") === "offline";
  const ok = !simulated && (await probe());
  const ms = Math.max(1, Math.round(performance.now() - start));
  document.body.dataset.state = ok ? "online" : "offline";
  $("status").textContent = ok
    ? "Online · " + ms + " ms"
    : simulated
      ? "Offline · Preview"
      : "Unreachable · " + ms + " ms";
  check.disabled = false;
  launch.hidden = !ok;
  $("banner").hidden = ok;
  play.href = ok ? LIVE_URL : "#local";
  $("action").textContent = ok ? "Play Live Now" : "Play locally";
  $("alternate").href = ok ? "#local" : "#gallery";
  $("altText").textContent = ok ? "Play locally" : "Gallery";
  $("alternate").setAttribute("aria-label", $("altText").textContent);
  $("alternate").querySelector("svg").style.display = ok ? "" : "none";
  $("retryLink").hidden = ok;
}
check.onclick = checkServer;
document.querySelectorAll("[role=tablist]").forEach((group) => {
  const tabs = [...group.querySelectorAll("[role=tab]")];
  tabs.forEach((tab, i) => {
    tab.onclick = () =>
      tabs.forEach((t) => {
        t.setAttribute("aria-selected", String(t === tab));
        t.tabIndex = t === tab ? 0 : -1;
        $(t.getAttribute("aria-controls")).hidden = t !== tab;
      });
    tab.onkeydown = (e) => {
      const next = {
        ArrowRight: i + 1,
        ArrowLeft: i - 1,
        Home: 0,
        End: tabs.length - 1,
      }[e.key];
      if (typeof next !== "number") return;
      e.preventDefault();
      const target = tabs[(next + tabs.length) % tabs.length];
      target.focus();
      target.click();
    };
  });
});
document.querySelectorAll("[data-copy]").forEach((button) => {
  button.onclick = async () => {
    const code = $(button.dataset.copy);
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = "Copied ✓";
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      button.textContent = "Selected";
    }
    setTimeout(() => (button.textContent = "Copy"), 2200);
  };
});
const slides = [
  ["monsoon", "Church Street · Monsoon Dusk", $("scene").alt],
  [
    "night",
    "Free Roam · Friday Night",
    "Red sports car near a Bengaluru auto rickshaw at night",
  ],
  [
    "cockpit",
    "Daily Rally · Cockpit",
    "Road seen through the driver's windscreen",
  ],
];
let current = 0;
function show(offset) {
  current = (current + slides.length + offset) % slides.length;
  const [image, caption, alt] = slides[current];
  $("scene").src = "./assets/" + image + ".webp";
  $("scene").alt = alt;
  $("caption").textContent = caption;
  $("count").textContent = "0" + (current + 1) + " / 03";
}
$("next").onclick = () => show(1);
$("prev").onclick = () => show(-1);
const windowsHint = $("folder").innerHTML;
for (const id of ["win", "mac"])
  $(id).addEventListener("click", () => {
    $("folder").innerHTML =
      id === "win"
        ? windowsHint
        : "In Terminal, type <b>cd</b> followed by a space, drag the extracted folder into the window and press Enter.";
  });
if (/Mac|Linux/.test(navigator.platform) && !navigator.maxTouchPoints)
  $("mac").click();
// Interactive keycap explorer (click or press real keys)
const keyButtons = [...document.querySelectorAll("#kbd-layout .key")];
const keyTitle = document.getElementById("key-title");
const keyDesc = document.getElementById("key-desc");
function selectKey(btn) {
  if (!btn) return;
  keyButtons.forEach((b) => b.classList.toggle("active", b === btn));
  if (keyTitle) keyTitle.textContent = btn.getAttribute("data-title") || "";
  if (keyDesc) keyDesc.textContent = btn.getAttribute("data-desc") || "";
}
keyButtons.forEach((btn) =>
  btn.addEventListener("click", () => selectKey(btn)),
);
const keyAlias = {
  ArrowUp: "KeyW",
  ArrowDown: "KeyS",
  ArrowLeft: "KeyA",
  ArrowRight: "KeyD",
};
addEventListener("keydown", (e) => {
  const code = keyAlias[e.code] || e.code;
  const match = keyButtons.find((b) => b.getAttribute("data-key") === code);
  if (match) selectKey(match);
});
$("again").onclick = checkServer;
checkServer();
