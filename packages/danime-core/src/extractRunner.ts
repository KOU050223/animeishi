interface DanimeExtractConfig {
  msgOk: string;
  msgErr: string;
  msgData: string;
  msgAck: string;
  schemaVersion: number;
  appOrigin: string;
}

interface ExtractedWork {
  workId: string;
  title: string;
  partIds: string[];
}

interface ExtractedEpisode {
  partId: string;
  watched: boolean;
  label: string;
  subtitle: string;
}

interface ExtractPayload {
  schemaVersion: number;
  completed: ExtractedWork[];
  history: ExtractedWork[];
  extractElapsedMs: number;
  episodes: Record<string, ExtractedEpisode[]>;
  episodeFetchFailures: number;
}

type ReportMessage =
  | { type: string; payload: ExtractPayload }
  | { type: string; message: string };

interface WindowWithNativeBridge extends Window {
  ReactNativeWebView?: {
    postMessage?: (message: string) => void;
  };
}

export async function runDanimeExtract(
  config: DanimeExtractConfig,
): Promise<void> {
  const BASE = "https://animestore.docomo.ne.jp/animestore/";
  const MSG_OK = config.msgOk;
  const MSG_ERR = config.msgErr;
  const MSG_DATA = config.msgData;
  const MSG_ACK = config.msgAck;
  const SCHEMA_VERSION = config.schemaVersion;
  const APP_ORIGIN = config.appOrigin;
  const nativeBridge = (window as WindowWithNativeBridge).ReactNativeWebView;

  // ブックマークレット経路では、抽出結果を受け取る Animeishi のタブを
  // ユーザーのクリックコンテキストのうちに同期で開く（非同期処理の後に
  // window.open するとポップアップブロックされるため）。
  let appWin: Window | null = null;
  if (!nativeBridge && APP_ORIGIN) {
    try {
      appWin = window.open(APP_ORIGIN + "/danime-import?recv=1", "_blank");
    } catch {
      appWin = null;
    }
  }

  function errorHint(code: string): string {
    const hints: Record<string, string> = {
      wrong_page:
        "dアニメストアのページ（animestore.docomo.ne.jp）を開いた状態で実行してください。",
      not_logged_in: "dアニメストアにログインしてから実行してください。",
      empty_result:
        "履歴データが取得できませんでした。履歴が空か、ページ構造が変更された可能性があります。",
      network_error:
        "通信に失敗しました。ネットワーク接続を確認してから実行してください。",
    };
    return "dアニメ履歴の取得に失敗しました。\n" + (hints[code] || code);
  }

  function copyToClipboard(text: string): void {
    const copying =
      navigator.clipboard && navigator.clipboard.writeText
        ? navigator.clipboard.writeText(text)
        : Promise.reject(new Error("clipboard unavailable"));
    void copying.then(
      function () {
        alert(
          "抽出結果をクリップボードにコピーしました。アプリの貼り付け欄に貼ってください。",
        );
      },
      function () {
        window.prompt(
          "以下をコピーしてアプリの貼り付け欄に貼ってください",
          text,
        );
      },
    );
  }

  function deliverToApp(targetWin: Window, payload: ExtractPayload): void {
    let acked = false;
    const send = function () {
      try {
        targetWin.postMessage({ type: MSG_DATA, payload: payload }, APP_ORIGIN);
      } catch {}
    };
    send();
    const timer = setInterval(send, 500);
    window.addEventListener("message", function onAck(e: MessageEvent) {
      if (e.source !== targetWin || e.origin !== APP_ORIGIN) return;
      const data = e.data as { type?: unknown } | null;
      if (!data || data.type !== MSG_ACK) return;
      acked = true;
      clearInterval(timer);
      window.removeEventListener("message", onAck);
      alert(
        "抽出結果を Animeishi に転送しました。開いたタブでレビューを続けてください。",
      );
    });
    setTimeout(function () {
      if (acked) return;
      clearInterval(timer);
      copyToClipboard(JSON.stringify(payload));
    }, 15000);
  }

  function report(obj: ReportMessage): void {
    if (nativeBridge && nativeBridge.postMessage) {
      nativeBridge.postMessage(JSON.stringify(obj));
      return;
    }
    if ("message" in obj) {
      if (appWin) {
        try {
          appWin.close();
        } catch {}
      }
      alert(errorHint(obj.message));
      return;
    }
    if (appWin && APP_ORIGIN) {
      deliverToApp(appWin, obj.payload);
      return;
    }
    copyToClipboard(JSON.stringify(obj.payload));
  }

  function parseDoc(html: string): Document {
    return new DOMParser().parseFromString(html, "text/html");
  }

  async function fetchDoc(url: string): Promise<Document> {
    let res: Response;
    try {
      res = await fetch(url, { credentials: "same-origin" });
    } catch {
      throw new Error("network_error");
    }
    if (!res.ok) throw new Error("HTTP " + String(res.status));
    // 未ログイン時は /animestore/auth → id.smt.docomo.ne.jp へリダイレクトされる。
    if (
      res.url.indexOf("/animestore/auth") !== -1 ||
      res.url.indexOf("id.smt.docomo.ne.jp") !== -1
    ) {
      throw new Error("not_logged_in");
    }
    return parseDoc(await res.text());
  }

  function totalPages(doc: Document): number {
    const el = doc.querySelector(".paging .onlySpLayout");
    if (!el || !el.textContent) return 1;
    const nums = el.textContent
      .split(/[^0-9]+/)
      .filter(Boolean)
      .map(function (n) {
        return parseInt(n, 10);
      });
    const last = nums[nums.length - 1];
    return nums.length >= 2 && last !== undefined ? last : 1;
  }

  function hrefParams(module: Element, key: string): string[] {
    const out: string[] = [];
    const re = new RegExp("[?&]" + key + "=([^&#]*)");
    const links = module.querySelectorAll("a[href]");
    for (let i = 0; i < links.length; i++) {
      const link = links[i];
      if (!link) continue;
      const href = link.getAttribute("href") || "";
      const m = href.match(re);
      const val = m && m[1];
      if (val && out.indexOf(val) === -1) out.push(val);
    }
    return out;
  }

  function cardWorkId(module: Element): string | null {
    const input = module.querySelector<HTMLInputElement>("input.workId");
    if (input && input.value) return input.value;
    const ids = hrefParams(module, "workId");
    return ids[0] || null;
  }

  function cardPartIds(module: Element): string[] {
    return hrefParams(module, "partId");
  }

  function cardTitle(module: Element): string {
    const el =
      module.querySelector("section > header p.line2") ||
      module.querySelector(".textContainerIn .line1 span") ||
      module.querySelector(".textContainer h3.line2") ||
      module.querySelector("h3.line2");
    return el && el.textContent ? el.textContent.trim() : "";
  }

  function extractCards(doc: Document): ExtractedWork[] {
    let modules = doc.querySelectorAll(
      ".itemWrapper:not(.onlySpLayout) > .itemModule",
    );
    if (modules.length === 0) {
      modules = doc.querySelectorAll(".itemModule");
    }
    const out: ExtractedWork[] = [];
    for (let i = 0; i < modules.length; i++) {
      const m = modules[i];
      if (!m) continue;
      const title = cardTitle(m);
      const workId = cardWorkId(m);
      if (!title && !workId) continue;
      out.push({
        workId: workId || "title:" + title,
        title: title,
        partIds: cardPartIds(m),
      });
    }
    return out;
  }

  function mergeWorks(items: ExtractedWork[]): ExtractedWork[] {
    const seen: Record<string, ExtractedWork> = {};
    const out: ExtractedWork[] = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it) continue;
      const prev = seen[it.workId];
      if (prev) {
        for (let j = 0; j < it.partIds.length; j++) {
          const pid = it.partIds[j];
          if (pid && prev.partIds.indexOf(pid) === -1) {
            prev.partIds.push(pid);
          }
        }
        if (!prev.title && it.title) prev.title = it.title;
        continue;
      }
      seen[it.workId] = it;
      out.push(it);
    }
    return out;
  }

  async function fetchList(
    path: string,
    query: string,
  ): Promise<ExtractedWork[]> {
    const doc = await fetchDoc(BASE + path + (query ? "?" + query : ""));
    let items = extractCards(doc);

    const params: Record<string, string> = {};
    const form = doc.querySelector("form[name=pageForm]");
    if (form) {
      const inputs = form.querySelectorAll<HTMLInputElement>("input");
      for (let i = 0; i < inputs.length; i++) {
        const inp = inputs[i];
        if (inp && inp.name) params[inp.name] = inp.value;
      }
    }

    const total = totalPages(doc);
    for (let page = 2; page <= total; page++) {
      params.selectPage = String(page);
      const qs = Object.keys(params)
        .map(function (k) {
          return (
            encodeURIComponent(k) + "=" + encodeURIComponent(params[k] || "")
          );
        })
        .join("&");
      const d = await fetchDoc(BASE + path + "?" + qs);
      items = items.concat(extractCards(d));
    }
    return items;
  }

  const PROGRESS_ID = "animeishi-danime-progress";

  function showProgress(text: string): void {
    try {
      let el = document.getElementById(PROGRESS_ID);
      if (!el) {
        el = document.createElement("div");
        el.id = PROGRESS_ID;
        el.setAttribute(
          "style",
          "position:fixed;top:8px;right:8px;z-index:2147483647;" +
            "background:rgba(30,30,60,0.92);color:#fff;font-size:12px;" +
            "padding:10px 14px;border-radius:8px;max-width:320px;" +
            "line-height:1.6;box-shadow:0 2px 8px rgba(0,0,0,0.3)",
        );
        document.body.appendChild(el);
      }
      el.textContent = text;
    } catch {}
  }

  function hideProgress(): void {
    try {
      const el = document.getElementById(PROGRESS_ID);
      if (el && el.parentNode) el.parentNode.removeChild(el);
    } catch {}
  }

  function textOf(el: Element | null): string {
    return el && el.textContent ? el.textContent.trim() : "";
  }

  function episodeCard(el: Element): Element {
    return el.closest(".itemModule") || el;
  }

  function isWatchedCard(card: Element, el: Element): boolean {
    return (
      card.classList.contains("watched") ||
      card.querySelector(".watched") !== null ||
      el.closest(".watched") !== null
    );
  }

  function mergeEpisode(
    byPart: Record<string, ExtractedEpisode>,
    partId: string,
    card: Element,
    link: Element,
  ): void {
    const numEl =
      card.querySelector(".number") ||
      card.querySelector(".textContainer .line1") ||
      card.querySelector("h3.line1");
    const label = textOf(numEl) || textOf(link);
    const subEl =
      card.querySelector(".line2") || card.querySelector("h3.line2");
    const subtitle = textOf(subEl);
    const watched = isWatchedCard(card, link);
    const prev = byPart[partId];
    if (prev) {
      prev.watched = prev.watched || watched;
      if (!prev.label && label) prev.label = label;
      if (!prev.subtitle && subtitle) prev.subtitle = subtitle;
    } else {
      byPart[partId] = {
        partId: partId,
        watched: watched,
        label: label,
        subtitle: subtitle,
      };
    }
  }

  function extractEpisodeCards(doc: Document): ExtractedEpisode[] {
    const byPart: Record<string, ExtractedEpisode> = {};
    const re = /[?&]partId=([^&#"']*)/;
    const links = doc.querySelectorAll("a[href]");
    for (let i = 0; i < links.length; i++) {
      const link = links[i];
      if (!link) continue;
      const m = (link.getAttribute("href") || "").match(re);
      if (!m || !m[1]) continue;
      mergeEpisode(byPart, m[1], episodeCard(link), link);
    }
    const clickable = doc.querySelectorAll("[onclick]");
    for (let i = 0; i < clickable.length; i++) {
      const el = clickable[i];
      if (!el) continue;
      const m = (el.getAttribute("onclick") || "").match(/partId=([^&#"']+)/);
      if (!m || !m[1]) continue;
      mergeEpisode(byPart, m[1], episodeCard(el), el);
    }
    const out: ExtractedEpisode[] = [];
    for (const k in byPart) {
      if (Object.prototype.hasOwnProperty.call(byPart, k)) {
        const ep = byPart[k];
        if (ep) out.push(ep);
      }
    }
    return out;
  }

  function sleep(ms: number): Promise<void> {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function createRateLimiter(intervalMs: number): () => Promise<void> {
    let nextAt = 0;
    return async function waitForSlot(): Promise<void> {
      const now = Date.now();
      const wait = nextAt - now;
      nextAt = (wait > 0 ? nextAt : now) + intervalMs;
      if (wait > 0) await sleep(wait);
    };
  }

  const EPISODE_CONCURRENCY = 2;
  const EPISODE_FETCH_INTERVAL_MS = 150;

  async function fetchAllWorkEpisodes(workIds: string[]): Promise<{
    episodes: Record<string, ExtractedEpisode[]>;
    failures: number;
  }> {
    const episodes: Record<string, ExtractedEpisode[]> = {};
    let failures = 0;
    let next = 0;
    let done = 0;
    const waitForSlot = createRateLimiter(EPISODE_FETCH_INTERVAL_MS);
    const worker = async function () {
      while (next < workIds.length) {
        const workId = workIds[next++];
        if (!workId) continue;
        await waitForSlot();
        try {
          const doc = await fetchDoc(
            BASE + "ci_pc?workId=" + encodeURIComponent(workId),
          );
          episodes[workId] = extractEpisodeCards(doc);
        } catch {
          failures++;
        }
        done++;
        showProgress(
          "Animeishi: 話の情報を取得しています（" +
            String(done) +
            " / " +
            String(workIds.length) +
            " 作品）\n取得が終わるまでこのタブは閉じないでください。",
        );
      }
    };
    const workers: Promise<void>[] = [];
    for (let i = 0; i < Math.min(EPISODE_CONCURRENCY, workIds.length); i++) {
      workers.push(worker());
    }
    await Promise.all(workers);
    return { episodes: episodes, failures: failures };
  }

  if (location.hostname !== "animestore.docomo.ne.jp") {
    if (appWin) {
      try {
        appWin.close();
      } catch {}
    }
    report({ type: MSG_ERR, message: "wrong_page" });
    return;
  }

  try {
    const t0 = Date.now();
    const completed = mergeWorks(await fetchList("mpa_cmp_pc", ""));
    const history = mergeWorks(await fetchList("mpa_hst_pc", "workType=0"));
    if (completed.length === 0 && history.length === 0) {
      throw new Error("empty_result");
    }

    const episodeWorkIds: Record<string, boolean> = {};
    const allWorks = completed.concat(history);
    for (let wi = 0; wi < allWorks.length; wi++) {
      const work = allWorks[wi];
      if (work && /^\d+$/.test(work.workId)) episodeWorkIds[work.workId] = true;
    }
    let epResult: {
      episodes: Record<string, ExtractedEpisode[]>;
      failures: number;
    } = { episodes: {}, failures: 0 };
    const epTargets = Object.keys(episodeWorkIds);
    if (epTargets.length > 0) {
      try {
        epResult = await fetchAllWorkEpisodes(epTargets);
      } finally {
        hideProgress();
      }
    }

    report({
      type: MSG_OK,
      payload: {
        schemaVersion: SCHEMA_VERSION,
        completed: completed,
        history: history,
        extractElapsedMs: Date.now() - t0,
        episodes: epResult.episodes,
        episodeFetchFailures: epResult.failures,
      },
    });
  } catch (e) {
    hideProgress();
    report({
      type: MSG_ERR,
      message: e instanceof Error && e.message ? e.message : String(e),
    });
  }
}
