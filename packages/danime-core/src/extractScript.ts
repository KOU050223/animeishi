import { DANIME_EXTRACT_SCHEMA_VERSION } from "./types";

export const DANIME_HISTORY_URL =
  "https://animestore.docomo.ne.jp/animestore/mpa_hst_pc?workType=0";

export const DANIME_EXTRACT_OK = "animeishi:danime-extract";
export const DANIME_EXTRACT_ERR = "animeishi:danime-extract-error";

export const DANIME_POSTBACK_DATA = "animeishi:danime-data";
export const DANIME_POSTBACK_ACK = "animeishi:danime-ack";

export const DANIME_ORIGIN = "https://animestore.docomo.ne.jp";

/**
 * @param appOrigin ブックマークレット経路で結果を postMessage する Animeishi 側
 *   オリジン（例: location.origin）。ネイティブ注入用は空文字（転送を無効化）。
 */
export function danimeExtractScript(appOrigin: string): string {
  return String.raw`
(async function () {
  var BASE = "https://animestore.docomo.ne.jp/animestore/";
  var MSG_OK = "${DANIME_EXTRACT_OK}";
  var MSG_ERR = "${DANIME_EXTRACT_ERR}";
  var MSG_DATA = "${DANIME_POSTBACK_DATA}";
  var MSG_ACK = "${DANIME_POSTBACK_ACK}";
  var SCHEMA_VERSION = ${DANIME_EXTRACT_SCHEMA_VERSION};
  var APP_ORIGIN = ${JSON.stringify(appOrigin)};

  // ブックマークレット経路では、抽出結果を受け取る Animeishi のタブを
  // ユーザーのクリックコンテキストのうちに同期で開く（非同期処理の後に
  // window.open するとポップアップブロックされるため）。
  var appWin = null;
  if (!window.ReactNativeWebView && APP_ORIGIN) {
    try {
      appWin = window.open(APP_ORIGIN + "/danime-import?recv=1", "_blank");
    } catch (e) {
      appWin = null;
    }
  }

  function errorHint(code) {
    var hints = {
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

  function copyToClipboard(text) {
    var copying =
      navigator.clipboard && navigator.clipboard.writeText
        ? navigator.clipboard.writeText(text)
        : Promise.reject(new Error("clipboard unavailable"));
    copying.then(
      function () {
        alert("抽出結果をクリップボードにコピーしました。アプリの貼り付け欄に貼ってください。");
      },
      function () {
        window.prompt("以下をコピーしてアプリの貼り付け欄に貼ってください", text);
      },
    );
  }

  function deliverToApp(payload) {
    var acked = false;
    var send = function () {
      try {
        appWin.postMessage({ type: MSG_DATA, payload: payload }, APP_ORIGIN);
      } catch (e) {}
    };
    send();
    var timer = setInterval(send, 500);
    window.addEventListener("message", function onAck(e) {
      if (e.source !== appWin || e.origin !== APP_ORIGIN) return;
      if (!e.data || e.data.type !== MSG_ACK) return;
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

  function report(obj) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify(obj));
      return;
    }
    if (obj.type === MSG_ERR) {
      if (appWin) {
        try {
          appWin.close();
        } catch (e) {}
      }
      alert(errorHint(obj.message));
      return;
    }
    if (appWin && APP_ORIGIN) {
      deliverToApp(obj.payload);
      return;
    }
    copyToClipboard(JSON.stringify(obj.payload));
  }

  function parseDoc(html) {
    return new DOMParser().parseFromString(html, "text/html");
  }

  async function fetchDoc(url) {
    var res;
    try {
      res = await fetch(url, { credentials: "same-origin" });
    } catch (e) {
      throw new Error("network_error");
    }
    if (!res.ok) throw new Error("HTTP " + res.status);
    // 未ログイン時は /animestore/auth → id.smt.docomo.ne.jp へリダイレクトされる。
    if (
      res.url.indexOf("/animestore/auth") !== -1 ||
      res.url.indexOf("id.smt.docomo.ne.jp") !== -1
    ) {
      throw new Error("not_logged_in");
    }
    return parseDoc(await res.text());
  }

  function totalPages(doc) {
    var el = doc.querySelector(".paging .onlySpLayout");
    if (!el || !el.textContent) return 1;
    var nums = el.textContent
      .split(/[^0-9]+/)
      .filter(Boolean)
      .map(function (n) { return parseInt(n, 10); });
    return nums.length >= 2 ? nums[nums.length - 1] : 1;
  }

  function hrefParams(module, key) {
    var out = [];
    var re = new RegExp("[?&]" + key + "=([^&#]*)");
    var links = module.querySelectorAll("a[href]");
    for (var i = 0; i < links.length; i++) {
      var href = links[i].getAttribute("href") || "";
      var m = href.match(re);
      if (m && out.indexOf(m[1]) === -1) out.push(m[1]);
    }
    return out;
  }

  function cardWorkId(module) {
    var input = module.querySelector("input.workId");
    if (input && input.value) return input.value;
    var ids = hrefParams(module, "workId");
    return ids.length ? ids[0] : null;
  }

  function cardPartIds(module) {
    return hrefParams(module, "partId");
  }

  function cardTitle(module) {
    var el =
      module.querySelector("section > header p.line2") ||
      module.querySelector(".textContainerIn .line1 span") ||
      module.querySelector(".textContainer h3.line2") ||
      module.querySelector("h3.line2");
    return el && el.textContent ? el.textContent.trim() : "";
  }

  function extractCards(doc) {
    var modules = doc.querySelectorAll(
      ".itemWrapper:not(.onlySpLayout) > .itemModule",
    );
    if (modules.length === 0) {
      modules = doc.querySelectorAll(".itemModule");
    }
    var out = [];
    for (var i = 0; i < modules.length; i++) {
      var m = modules[i];
      var title = cardTitle(m);
      var workId = cardWorkId(m);
      if (!title && !workId) continue;
      out.push({
        workId: workId || "title:" + title,
        title: title,
        partIds: cardPartIds(m),
      });
    }
    return out;
  }

  function mergeWorks(items) {
    var seen = {};
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var prev = seen[it.workId];
      if (prev) {
        for (var j = 0; j < it.partIds.length; j++) {
          if (prev.partIds.indexOf(it.partIds[j]) === -1) {
            prev.partIds.push(it.partIds[j]);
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

  async function fetchList(path, query) {
    var doc = await fetchDoc(BASE + path + (query ? "?" + query : ""));
    var items = extractCards(doc);

    var params = {};
    var form = doc.querySelector("form[name=pageForm]");
    if (form) {
      var inputs = form.querySelectorAll("input");
      for (var i = 0; i < inputs.length; i++) {
        var inp = inputs[i];
        if (inp.name) params[inp.name] = inp.value;
      }
    }

    var total = totalPages(doc);
    for (var page = 2; page <= total; page++) {
      params.selectPage = String(page);
      var qs = Object.keys(params)
        .map(function (k) {
          return encodeURIComponent(k) + "=" + encodeURIComponent(params[k]);
        })
        .join("&");
      var d = await fetchDoc(BASE + path + "?" + qs);
      items = items.concat(extractCards(d));
    }
    return items;
  }

  var PROGRESS_ID = "animeishi-danime-progress";

  function showProgress(text) {
    try {
      var el = document.getElementById(PROGRESS_ID);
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
    } catch (e) {}
  }

  function hideProgress() {
    try {
      var el = document.getElementById(PROGRESS_ID);
      if (el && el.parentNode) el.parentNode.removeChild(el);
    } catch (e) {}
  }

  function textOf(el) {
    return el && el.textContent ? el.textContent.trim() : "";
  }

  function episodeCard(el) {
    if (!el || !el.closest) return el;
    return el.closest(".itemModule") || el;
  }

  function isWatchedCard(card, el) {
    if (card.classList && card.classList.contains("watched")) return true;
    if (card.querySelector && card.querySelector(".watched")) return true;
    if (el && el.closest && el.closest(".watched")) return true;
    return false;
  }

  function mergeEpisode(byPart, partId, card, link) {
    var label = "";
    var subtitle = "";
    if (card && card.querySelector) {
      var numEl =
        card.querySelector(".number") ||
        card.querySelector(".textContainer .line1") ||
        card.querySelector("h3.line1");
      label = textOf(numEl);
      var subEl =
        card.querySelector(".line2") || card.querySelector("h3.line2");
      subtitle = textOf(subEl);
    }
    if (!label) label = textOf(link);
    var watched = isWatchedCard(card, link);
    var prev = byPart[partId];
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

  function extractEpisodeCards(doc) {
    var byPart = {};
    var re = /[?&]partId=([^&#"']*)/;
    var links = doc.querySelectorAll("a[href]");
    var i, m;
    for (i = 0; i < links.length; i++) {
      m = (links[i].getAttribute("href") || "").match(re);
      if (!m || !m[1]) continue;
      var card = episodeCard(links[i]);
      mergeEpisode(byPart, m[1], card, links[i]);
    }
    var clickable = doc.querySelectorAll("[onclick]");
    for (i = 0; i < clickable.length; i++) {
      m = (clickable[i].getAttribute("onclick") || "").match(
        /partId=([^&#"']+)/,
      );
      if (!m || !m[1]) continue;
      var c2 = episodeCard(clickable[i]);
      mergeEpisode(byPart, m[1], c2, clickable[i]);
    }
    var out = [];
    for (var k in byPart) {
      if (Object.prototype.hasOwnProperty.call(byPart, k)) out.push(byPart[k]);
    }
    return out;
  }

  function sleep(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  var EPISODE_CONCURRENCY = 2;
  var EPISODE_FETCH_INTERVAL_MS = 150;

  async function fetchAllWorkEpisodes(workIds) {
    var episodes = {};
    var failures = 0;
    var next = 0;
    var done = 0;
    var nextAt = 0;
    var worker = async function () {
      while (next < workIds.length) {
        var workId = workIds[next++];
        var now = Date.now();
        var wait = nextAt - now;
        nextAt = (wait > 0 ? nextAt : now) + EPISODE_FETCH_INTERVAL_MS;
        if (wait > 0) await sleep(wait);
        try {
          var doc = await fetchDoc(
            BASE + "ci_pc?workId=" + encodeURIComponent(workId),
          );
          episodes[workId] = extractEpisodeCards(doc);
        } catch (e) {
          failures++;
        }
        done++;
        showProgress(
          "Animeishi: 話の情報を取得しています（" +
            done +
            " / " +
            workIds.length +
            " 作品）\n取得が終わるまでこのタブは閉じないでください。",
        );
      }
    };
    var workers = [];
    for (var i = 0; i < Math.min(EPISODE_CONCURRENCY, workIds.length); i++) {
      workers.push(worker());
    }
    await Promise.all(workers);
    return { episodes: episodes, failures: failures };
  }

  if (location.hostname !== "animestore.docomo.ne.jp") {
    if (appWin) {
      try {
        appWin.close();
      } catch (e) {}
    }
    report({ type: MSG_ERR, message: "wrong_page" });
    return;
  }

  try {
    var t0 = Date.now();
    var completed = mergeWorks(await fetchList("mpa_cmp_pc", ""));
    var history = mergeWorks(await fetchList("mpa_hst_pc", "workType=0"));
    if (completed.length === 0 && history.length === 0) {
      throw new Error("empty_result");
    }

    var episodeWorkIds = {};
    var allWorks = completed.concat(history);
    for (var wi = 0; wi < allWorks.length; wi++) {
      var wid = allWorks[wi].workId;
      if (/^\d+$/.test(wid)) episodeWorkIds[wid] = true;
    }
    var epResult = { episodes: {}, failures: 0 };
    var epTargets = Object.keys(episodeWorkIds);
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
      message: e && e.message ? String(e.message) : String(e),
    });
  }
})();
`;
}

export const DANIME_EXTRACT_SCRIPT = danimeExtractScript("");

/**
 * Web 版でユーザーにブックマーク登録させるための javascript: URL。
 *
 * @param appOrigin 抽出結果の転送先となる Animeishi Web のオリジン
 *   （呼び出し側で location.origin を渡す。デプロイ先で変わるため埋め込み必須）。
 */
export function buildDanimeBookmarklet(appOrigin: string): string {
  return `javascript:${encodeURIComponent(danimeExtractScript(appOrigin))}`;
}
