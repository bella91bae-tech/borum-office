(function () {
  "use strict";

  const CFG = window.REELS_HUB_CONFIG || {
    siteTitle: "헬스장 릴스 아이디어 보드",
    subtitle: "매주 금요일 업데이트 · 원본 영상 · 상세 적용 팁 · 썸네일 10선",
    syncEndpoint: "",
    centers: [
      { id: "jihaeng", name: "지행점", fullName: "운동가짐 지행점" },
      { id: "byeollae", name: "별내점", fullName: "운동가짐 별내점" },
      { id: "addgym", name: "애드짐", fullName: "애드짐" }
    ]
  };

  const LOCAL_KEY = "gym_reels_hub_status_v1";
  const BASE = document.documentElement.getAttribute("data-base") || "./";
  const PINNED_WEEK = document.documentElement.getAttribute("data-week") || "";

  let weeksMeta = null;
  let currentEdition = null;
  let statusMap = loadLocal();
  let filterMode = "all";
  let searchQuery = "";
  let openRefId = null;
  let syncLive = false;

  const $ = (id) => document.getElementById(id);

  function loadLocal() {
    try {
      return JSON.parse(localStorage.getItem(LOCAL_KEY) || "{}") || {};
    } catch (e) {
      return {};
    }
  }

  function saveLocal() {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(statusMap));
    } catch (e) {}
  }

  function sKey(weekId, refId, centerId) {
    return weekId + "__" + refId + "__" + centerId;
  }

  function getStatus(weekId, refId, centerId) {
    return statusMap[sKey(weekId, refId, centerId)] || { done: false, updatedAt: "", memo: "" };
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function nowKST() {
    const d = new Date();
    const kst = new Date(d.getTime() + (9 * 60 + d.getTimezoneOffset()) * 60000);
    const pad = (n) => String(n).padStart(2, "0");
    return (
      kst.getFullYear() + "-" + pad(kst.getMonth() + 1) + "-" + pad(kst.getDate()) +
      " " + pad(kst.getHours()) + ":" + pad(kst.getMinutes())
    );
  }

  let toastTimer = null;
  function toast(msg) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 1900);
  }

  function copyText(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => toast(okMsg || "복사했어요!"),
        () => fallbackCopy(text, okMsg)
      );
    } else {
      fallbackCopy(text, okMsg);
    }
  }

  function fallbackCopy(text, okMsg) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      toast(okMsg || "복사했어요!");
    } catch (e) {
      toast("길게 눌러 복사해 주세요");
    }
    document.body.removeChild(ta);
  }

  function normalizeWeekPart(raw) {
    const s = String(raw || "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const d = new Date(s);
    if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    return s;
  }

  function normalizeUpdatedAt(raw) {
    const s = String(raw || "").trim();
    if (!s || /^\d{4}-\d{2}-\d{2}/.test(s)) return s;
    const d = new Date(s);
    if (!isNaN(d.getTime())) return d.toISOString().slice(0, 16).replace("T", " ");
    return s;
  }

  function normalizeStatuses(rawMap) {
    const out = {};
    if (!rawMap || typeof rawMap !== "object") return out;
    Object.keys(rawMap).forEach((k) => {
      const parts = k.split("__");
      if (parts.length < 3) return;
      const weekId = normalizeWeekPart(parts[0]);
      const centerId = parts[parts.length - 1];
      const refId = parts.slice(1, parts.length - 1).join("__");
      const v = rawMap[k] || {};
      out[sKey(weekId, refId, centerId)] = {
        done: !!v.done,
        updatedAt: normalizeUpdatedAt(v.updatedAt),
        memo: v.memo ? String(v.memo) : ""
      };
    });
    return out;
  }

  async function pullRemoteStatuses(showToast) {
    if (!CFG.syncEndpoint) {
      syncLive = false;
      renderSyncBadge();
      return;
    }
    try {
      const url = CFG.syncEndpoint + (CFG.syncEndpoint.includes("?") ? "&" : "?") + "t=" + Date.now();
      const res = await fetch(url, { method: "GET" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (data && data.ok && data.statuses) {
        statusMap = normalizeStatuses(data.statuses);
        saveLocal();
        syncLive = true;
        renderSyncBadge();
        renderProgress();
        renderCards();
        if (openRefId) renderIdeaModal(openRefId);
        if (showToast) toast("최신 체크 현황을 불러왔어요!");
      }
    } catch (err) {
      syncLive = false;
      renderSyncBadge();
      if (showToast) toast("실시간 연결을 확인해 주세요 (임시 저장 표시 중)");
    }
  }

  async function pushRemoteStatus(weekId, refId, centerId, payload) {
    if (!CFG.syncEndpoint) return;
    try {
      const res = await fetch(CFG.syncEndpoint, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          weekId: weekId,
          refId: refId,
          center: centerId,
          done: !!payload.done,
          memo: payload.memo || ""
        })
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (data && data.ok) {
        statusMap[sKey(weekId, refId, centerId)] = {
          done: !!data.done,
          updatedAt: data.updatedAt || payload.updatedAt,
          memo: data.memo || ""
        };
        saveLocal();
        syncLive = true;
        renderSyncBadge();
      }
    } catch (err) {
      syncLive = false;
      renderSyncBadge();
      toast("서버 반영 지연 · 이 기기에는 저장됐어요");
    }
  }

  function toggleCenter(refId, centerId) {
    if (!currentEdition) return;
    const wk = currentEdition.week_id;
    const prev = getStatus(wk, refId, centerId);
    const next = {
      done: !prev.done,
      updatedAt: nowKST(),
      memo: prev.memo || ""
    };
    statusMap[sKey(wk, refId, centerId)] = next;
    saveLocal();
    const cObj = CFG.centers.find((c) => c.id === centerId);
    const cName = cObj ? cObj.name : centerId;
    toast(cName + (next.done ? " 업로드 완료로 표시했어요" : " 완료 표시를 풀었어요"));
    renderProgress();
    renderCards();
    if (openRefId === refId) renderIdeaModal(refId);
    pushRemoteStatus(wk, refId, centerId, next);
  }

  function saveMemo(refId, centerId, memoVal) {
    if (!currentEdition) return;
    const wk = currentEdition.week_id;
    const prev = getStatus(wk, refId, centerId);
    const next = {
      done: !!prev.done,
      updatedAt: nowKST(),
      memo: memoVal.trim()
    };
    statusMap[sKey(wk, refId, centerId)] = next;
    saveLocal();
    const cObj = CFG.centers.find((c) => c.id === centerId);
    toast((cObj ? cObj.name : centerId) + " 메모를 저장했어요");
    pushRemoteStatus(wk, refId, centerId, next);
  }

  function renderSyncBadge() {
    const el = $("syncPill");
    if (!el) return;
    if (syncLive && CFG.syncEndpoint) {
      el.classList.add("live");
      el.innerHTML = '<span class="dot"></span>실시간 센터 공유 중';
    } else if (CFG.syncEndpoint) {
      el.classList.remove("live");
      el.innerHTML = '<span class="dot"></span>동기화 재시도 필요';
    } else {
      el.classList.remove("live");
      el.innerHTML = '<span class="dot"></span>기기 임시 저장 · 실시간 공유 설정';
    }
  }

  function renderWeeksNav() {
    const strip = $("weeksStrip");
    if (!strip || !weeksMeta) return;
    const activeWeek = currentEdition ? currentEdition.week_id : weeksMeta.latest;
    $("weeksCount").textContent = "총 " + weeksMeta.weeks.length + "개 주차 페이지";
    strip.innerHTML = weeksMeta.weeks
      .map((w) => {
        const href = BASE + w.path;
        const activeCls = w.week_id === activeWeek ? " active" : "";
        return (
          '<a class="week-link' + activeCls + '" href="' + esc(href) + '">' +
            '<span class="wk-date">' + esc(w.week_id) + ' (' + esc(w.issue) + ')</span>' +
            '<span class="wk-title">' + esc(w.title) + '</span>' +
          '</a>'
        );
      })
      .join("");
  }

  function renderEditionBanner() {
    if (!currentEdition) return;
    $("editionTitle").textContent = currentEdition.label + " · " + currentEdition.title;
    $("editionMeta").textContent =
      "업데이트 " + currentEdition.updated_at + " · 총 " + currentEdition.items.length + "개 릴스";
    $("editionSummary").textContent = currentEdition.summary || "";
    const nb = $("nextUpdate");
    if (nb) {
      nb.innerHTML = "다음 업데이트 <strong>" + esc(currentEdition.next_update || "매주 금요일") + "</strong>";
    }
  }

  function renderProgress() {
    const grid = $("progressGrid");
    if (!grid || !currentEdition) return;
    const total = currentEdition.items.length || 1;
    const wk = currentEdition.week_id;
    grid.innerHTML = CFG.centers
      .map((c) => {
        const doneCount = currentEdition.items.filter((it) => getStatus(wk, it.id, c.id).done).length;
        const pct = Math.round((doneCount / total) * 100);
        const fKey = "undone_" + c.id;
        const isAct = filterMode === fKey ? " active" : "";
        return (
          '<button type="button" class="prog-card' + isAct + '" data-filter="' + esc(fKey) + '">' +
            '<div class="prog-top">' +
              '<span class="prog-name">' + esc(c.name) + '</span>' +
              '<span class="prog-num"><strong>' + doneCount + '</strong> / ' + total + '</span>' +
            '</div>' +
            '<div class="prog-bar"><div class="prog-fill" style="width:' + pct + '%"></div></div>' +
          '</button>'
        );
      })
      .join("");
    grid.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const f = btn.getAttribute("data-filter");
        filterMode = filterMode === f ? "all" : f;
        renderChips();
        renderProgress();
        renderCards();
      });
    });
  }

  function renderChips() {
    const row = $("chipRow");
    if (!row) return;
    const chips = [
      { id: "all", label: "전체" },
      { id: "main", label: "메인 9칸 대표" },
      { id: "viral", label: "단발 유입용" }
    ];
    CFG.centers.forEach((c) => {
      chips.push({ id: "undone_" + c.id, label: c.name + " 미사용" });
    });
    chips.push({ id: "any_done", label: "1곳+ 업로드 완료" });
    row.innerHTML = chips
      .map(
        (ch) =>
          '<button type="button" class="chip' + (filterMode === ch.id ? " on" : "") + '" data-chip="' + esc(ch.id) + '">' +
            esc(ch.label) +
          "</button>"
      )
      .join("");
    row.querySelectorAll("[data-chip]").forEach((btn) => {
      btn.addEventListener("click", () => {
        filterMode = btn.getAttribute("data-chip");
        renderChips();
        renderProgress();
        renderCards();
      });
    });
  }

  function filteredItems() {
    if (!currentEdition) return [];
    const wk = currentEdition.week_id;
    const q = searchQuery.trim().toLowerCase();
    return currentEdition.items.filter((it) => {
      if (filterMode === "main" && it.usage !== "main") return false;
      if (filterMode === "viral" && it.usage !== "viral") return false;
      if (filterMode.startsWith("undone_")) {
        const cid = filterMode.slice("undone_".length);
        if (getStatus(wk, it.id, cid).done) return false;
      }
      if (filterMode === "any_done") {
        const any = CFG.centers.some((c) => getStatus(wk, it.id, c.id).done);
        if (!any) return false;
      }
      if (q) {
        const hay = [
          it.title, it.account, it.format, it.industry, it.tip, it.idea_title, it.why,
          (it.thumbnails || []).join(" ")
        ].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderCards() {
    const grid = $("cardsGrid");
    if (!grid || !currentEdition) return;
    const wk = currentEdition.week_id;
    const list = filteredItems();
    if (!list.length) {
      grid.innerHTML = '<div class="empty-state">조건에 맞는 릴스가 없어요. 필터를 풀거나 다른 검색어를 입력해 보세요.</div>';
      return;
    }
    grid.innerHTML = list
      .map((it) => {
        const allDone = CFG.centers.every((c) => getStatus(wk, it.id, c.id).done);
        const doneCount = CFG.centers.filter((c) => getStatus(wk, it.id, c.id).done).length;
        const usageBadge =
          it.usage === "main"
            ? '<span class="badge badge-main">메인 9칸 대표</span>'
            : '<span class="badge badge-viral">단발 유입용 · 그리드 제외 권장</span>';
        const centerBtns = CFG.centers
          .map((c) => {
            const st = getStatus(wk, it.id, c.id);
            return (
              '<button type="button" class="center-btn' + (st.done ? " done" : "") + '" ' +
                'data-toggle-ref="' + esc(it.id) + '" data-toggle-center="' + esc(c.id) + '" ' +
                'aria-pressed="' + (st.done ? "true" : "false") + '">' +
                (st.done ? "✅ " : "⬜ ") + esc(c.name) +
              "</button>"
            );
          })
          .join("");

        return (
          '<article class="reel-card' + (allDone ? " all-done" : "") + '">' +
            '<div class="card-badges">' +
              '<span class="badge badge-mult">' + esc(it.mult) + ' 배수</span>' +
              usageBadge +
              '<span class="badge badge-date">' + esc(it.date) + '</span>' +
            '</div>' +
            '<h2 class="card-title">' +
              '<a href="' + esc(it.source_url) + '" target="_blank" rel="noopener noreferrer">' +
                esc(it.title) +
              '</a>' +
            '</h2>' +
            '<div class="card-stats">' +
              '<span><strong>' + esc(it.account) + '</strong></span>' +
              '<span>조회 <strong>' + esc(it.views) + '</strong></span>' +
              '<span>포맷 <strong>' + esc(it.format) + '</strong></span>' +
            '</div>' +
            '<div class="card-tip-preview">' + esc(it.tip) + '</div>' +
            '<div class="card-actions">' +
              '<a class="btn btn-ig" href="' + esc(it.source_url) + '" target="_blank" rel="noopener noreferrer">원본 영상 ↗</a>' +
              '<button type="button" class="btn btn-idea" data-open-idea="' + esc(it.id) + '">💡 아이디어·썸네일 10개</button>' +
            '</div>' +
            '<div class="center-checks">' +
              '<div class="center-checks-label">' +
                '<span>제작·업로드 완료 체크 (클릭 시 토글)</span>' +
                '<span>' + doneCount + ' / ' + CFG.centers.length + '곳 완료</span>' +
              '</div>' +
              '<div class="center-btn-row">' + centerBtns + '</div>' +
            '</div>' +
          '</article>'
        );
      })
      .join("");

    grid.querySelectorAll("[data-open-idea]").forEach((btn) => {
      btn.addEventListener("click", () => openIdeaModal(btn.getAttribute("data-open-idea")));
    });
    grid.querySelectorAll("[data-toggle-ref]").forEach((btn) => {
      btn.addEventListener("click", () => {
        toggleCenter(btn.getAttribute("data-toggle-ref"), btn.getAttribute("data-toggle-center"));
      });
    });
  }

  function buildFullCopyText(it) {
    const lines = [];
    lines.push("[" + it.usage_label + "] " + it.idea_title);
    lines.push("");
    lines.push("■ 우리 헬스장 적용 팁");
    lines.push(it.tip);
    if (it.tip_details) {
      lines.push("- 콘셉트: " + it.tip_details.concept);
      lines.push("- 촬영 구도·출연: " + it.tip_details.shoot);
      lines.push("- 첫 3초 훅·편집: " + it.tip_details.hook_edit);
      lines.push("- 참여 유도(CTA): " + it.tip_details.cta);
      lines.push("- 주의할 점: " + it.tip_details.caution);
    }
    lines.push("");
    lines.push("■ 썸네일 문구 10개 추천");
    (it.thumbnails || []).forEach((t, i) => {
      lines.push((i + 1) + ". " + t.replace(/\n/g, " / "));
    });
    lines.push("");
    lines.push("■ 원본 참고: " + it.source_url);
    return lines.join("\n");
  }

  function renderIdeaModal(refId) {
    if (!currentEdition) return;
    const it = currentEdition.items.find((x) => x.id === refId);
    if (!it) return;
    const wk = currentEdition.week_id;

    const badgeEl = $("modalBadges");
    badgeEl.innerHTML =
      '<span class="badge badge-mult">' + esc(it.mult) + ' 배수</span>' +
      (it.usage === "main"
        ? '<span class="badge badge-main">메인 9칸 대표용</span>'
        : '<span class="badge badge-viral">단발 유입용 · 그리드 제외 권장</span>') +
      '<span class="badge badge-date">' + esc(it.duration || "10~15초") + ' · ' + esc(it.cast || "직원 1명") + '</span>';

    $("modalTitle").textContent = it.idea_title || it.title;

    const td = it.tip_details || {};
    const thumbHtml = (it.thumbnails || [])
      .map(
        (t, idx) =>
          '<div class="thumb-item">' +
            '<div class="thumb-left">' +
              '<span class="thumb-num">' + (idx + 1) + '</span>' +
              '<div class="thumb-text">' + esc(t) + '</div>' +
            '</div>' +
            '<button type="button" class="copy-mini" data-copy-thumb="' + idx + '">복사</button>' +
          '</div>'
      )
      .join("");

    const cutHtml = (it.cuts || [])
      .map(
        (c) =>
          '<div class="cut-item">' +
            '<span class="cut-time">' + esc(c.t) + '</span>' +
            '<div>' + esc(c.x) + '</div>' +
          '</div>'
      )
      .join("");

    const centerSectionHtml = CFG.centers
      .map((c) => {
        const st = getStatus(wk, it.id, c.id);
        return (
          '<div style="display:flex;flex-direction:column;gap:6px;padding:9px;background:var(--surface);border:1px solid var(--border);border-radius:10px;">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
              '<button type="button" class="center-btn' + (st.done ? " done" : "") + '" style="flex:0 0 auto;min-width:118px;" ' +
                'data-m-toggle="' + esc(c.id) + '">' +
                (st.done ? "✅ " : "⬜ ") + esc(c.fullName) +
              '</button>' +
              '<span style="font-size:11px;color:var(--muted);">' +
                (st.updatedAt ? esc(st.updatedAt) + " 갱신" : "아직 미사용") +
              '</span>' +
            '</div>' +
            '<div style="display:flex;gap:6px;">' +
              '<input type="text" class="memo-input" data-m-memo="' + esc(c.id) + '" ' +
                'placeholder="' + esc(c.name) + ' 메모 (예: 담당자명, 업로드 날짜)" value="' + esc(st.memo || "") + '">' +
              '<button type="button" class="copy-mini" style="height:38px;" data-m-save="' + esc(c.id) + '">저장</button>' +
            '</div>' +
          '</div>'
        );
      })
      .join("");

    $("modalBody").innerHTML =
      '<div class="sec-box">' +
        '<div class="sec-head">' +
          '<h3>🎯 우리 헬스장 적용 팁</h3>' +
          '<button type="button" class="copy-mini" id="btnCopyTip">팁 전체 복사</button>' +
        '</div>' +
        '<p class="tip-main">' + esc(it.tip) + '</p>' +
        '<div class="tip-detail-list">' +
          (td.concept ? '<div class="tip-detail-item"><span class="td-label">핵심 콘셉트</span>' + esc(td.concept) + '</div>' : "") +
          (td.shoot ? '<div class="tip-detail-item"><span class="td-label">촬영 구도 · 출연 부담</span>' + esc(td.shoot) + '</div>' : "") +
          (td.hook_edit ? '<div class="tip-detail-item"><span class="td-label">첫 3초 훅 · 편집 포인트</span>' + esc(td.hook_edit) + '</div>' : "") +
          (td.cta ? '<div class="tip-detail-item"><span class="td-label">댓글 · 저장 · 공유 유도</span>' + esc(td.cta) + '</div>' : "") +
          (td.caution ? '<div class="tip-detail-item"><span class="td-label">촬영 시 주의할 점</span>' + esc(td.caution) + '</div>' : "") +
        '</div>' +
      '</div>' +

      '<div class="sec-box">' +
        '<div class="sec-head">' +
          '<h3>🖼️ 썸네일 문구 10개 추천</h3>' +
          '<button type="button" class="copy-mini" id="btnCopyAllThumbs">10개 전체 복사</button>' +
        '</div>' +
        '<div class="thumb-grid">' + thumbHtml + '</div>' +
      '</div>' +

      '<div class="sec-box">' +
        '<div class="sec-head">' +
          '<h3>🎬 바로 찍는 컷 흐름 (' + esc(it.duration || "") + ')</h3>' +
          '<button type="button" class="copy-mini" id="btnCopyAllGuide">아이디어 전체 복사</button>' +
        '</div>' +
        '<div class="cut-list">' + cutHtml + '</div>' +
      '</div>' +

      '<div class="sec-box">' +
        '<div class="sec-head"><h3>📊 원본 영상이 터진 이유</h3></div>' +
        '<p class="why-text">' +
          '<strong>' + esc(it.account) + '</strong> · ' + esc(it.views) + ' (' + esc(it.mult) + ' 배수) · ' + esc(it.extra || "") +
          '<br><br>' + esc(it.why) +
        '</p>' +
      '</div>' +

      '<div class="sec-box">' +
        '<div class="sec-head"><h3>✅ 센터별 제작·업로드 체크</h3></div>' +
        '<div style="display:flex;flex-direction:column;gap:8px;">' + centerSectionHtml + '</div>' +
      '</div>' +

      '<div class="modal-foot-links">' +
        '<a class="btn btn-ig" href="' + esc(it.source_url) + '" target="_blank" rel="noopener noreferrer">원본 영상 보러 가기 ↗</a>' +
        '<button type="button" class="btn btn-sub" id="btnCloseModalBottom">닫기</button>' +
      '</div>';

    $("btnCopyTip").addEventListener("click", () => {
      const text = [
        it.tip,
        td.concept ? "\n[핵심 콘셉트] " + td.concept : "",
        td.shoot ? "[촬영 구도·출연] " + td.shoot : "",
        td.hook_edit ? "[첫 3초 훅·편집] " + td.hook_edit : "",
        td.cta ? "[댓글·저장·공유 유도] " + td.cta : "",
        td.caution ? "[주의할 점] " + td.caution : ""
      ].filter(Boolean).join("\n");
      copyText(text, "적용 팁을 복사했어요!");
    });

    $("btnCopyAllThumbs").addEventListener("click", () => {
      const list = (it.thumbnails || []).map((t, i) => (i + 1) + ". " + t.replace(/\n/g, " / ")).join("\n");
      copyText(list, "썸네일 문구 10개를 복사했어요!");
    });

    $("btnCopyAllGuide").addEventListener("click", () => {
      copyText(buildFullCopyText(it), "아이디어 전체를 복사했어요!");
    });

    $("modalBody").querySelectorAll("[data-copy-thumb]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-copy-thumb"));
        const raw = (it.thumbnails || [])[idx] || "";
        copyText(raw, (idx + 1) + "번 썸네일 문구를 복사했어요!");
      });
    });

    $("modalBody").querySelectorAll("[data-m-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        toggleCenter(it.id, btn.getAttribute("data-m-toggle"));
      });
    });

    $("modalBody").querySelectorAll("[data-m-save]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cid = btn.getAttribute("data-m-save");
        const inp = $("modalBody").querySelector('[data-m-memo="' + cid + '"]');
        saveMemo(it.id, cid, inp ? inp.value : "");
      });
    });

    $("btnCloseModalBottom").addEventListener("click", closeModal);
  }

  function openIdeaModal(refId) {
    openRefId = refId;
    renderIdeaModal(refId);
    $("ideaModal").classList.add("open");
    document.body.style.overflow = "hidden";
  }

  function openSyncModal() {
    openRefId = null;
    $("modalBadges").innerHTML = '<span class="badge badge-main">센터 간 실시간 공유 안내</span>';
    $("modalTitle").textContent = "3개 센터 체크 실시간 동기화 설정";
    const statusText = CFG.syncEndpoint
      ? (syncLive ? "현재 Google 시트와 실시간 연결돼 있습니다. 어느 폰에서 체크하든 즉시 반영돼요." : "엔드포인트가 등록돼 있지만 현재 응답이 없어 기기 임시 저장으로 표시 중입니다.")
      : "아직 실시간 공유 URL이 연결되지 않아, 지금은 각자 사용하는 기기 브라우저에만 체크가 저장됩니다.";
    $("modalBody").innerHTML =
      '<div class="sec-box">' +
        '<p class="tip-main" style="margin-bottom:0;">' + esc(statusText) + '</p>' +
      '</div>' +
      '<div class="sec-box">' +
        '<div class="sec-head"><h3>연결 방법 (관리자 1회 · 약 1분)</h3></div>' +
        '<div class="tip-detail-list">' +
          '<div class="tip-detail-item"><span class="td-label">1단계</span>Google 스프레드시트 <strong>릴스 아이디어 센터별 사용 현황</strong> 열기 → [확장 프로그램] → [Apps Script]</div>' +
          '<div class="tip-detail-item"><span class="td-label">2단계</span>저장소의 <code>sync-apps-script.gs</code> 코드를 붙여 넣고 저장</div>' +
          '<div class="tip-detail-item"><span class="td-label">3단계</span>[배포] → [새 배포] → 유형: <strong>웹 앱</strong> (실행 주체: 나 / 액세스 권한: 모든 사용자)</div>' +
          '<div class="tip-detail-item"><span class="td-label">4단계</span>발급된 <code>/exec</code> 주소를 <code>config.js</code>의 <code>syncEndpoint</code>에 넣으면 로그인 없이 전 직원이 실시간 체크를 공유합니다.</div>' +
        '</div>' +
      '</div>' +
      '<button type="button" class="btn btn-sub" id="btnCloseSync">닫기</button>';
    $("btnCloseSync").addEventListener("click", closeModal);
    $("ideaModal").classList.add("open");
    document.body.style.overflow = "hidden";
  }

  function closeModal() {
    openRefId = null;
    $("ideaModal").classList.remove("open");
    document.body.style.overflow = "";
  }

  async function init() {
    $("siteTitle").textContent = CFG.siteTitle;
    $("siteSubtitle").textContent = CFG.subtitle;
    renderSyncBadge();

    $("syncPill").addEventListener("click", openSyncModal);
    $("modalClose").addEventListener("click", closeModal);
    $("ideaModal").addEventListener("click", (e) => {
      if (e.target === $("ideaModal")) closeModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeModal();
    });

    $("searchInput").addEventListener("input", (e) => {
      searchQuery = e.target.value;
      renderCards();
    });
    $("btnRefresh").addEventListener("click", () => {
      if (CFG.syncEndpoint) pullRemoteStatuses(true);
      else toast("실시간 공유 연결 전이에요 (이 기기 저장 표시 중)");
    });

    try {
      const idxRes = await fetch(BASE + "weeks/index.json?t=" + Date.now());
      weeksMeta = await idxRes.json();
      const targetWeek = PINNED_WEEK || weeksMeta.latest;
      const wkEntry = weeksMeta.weeks.find((w) => w.week_id === targetWeek) || weeksMeta.weeks[0];
      const edRes = await fetch(BASE + wkEntry.data_path + "?t=" + Date.now());
      currentEdition = await edRes.json();
    } catch (e) {
      $("cardsGrid").innerHTML =
        '<div class="empty-state">주간 데이터를 불러오지 못했어요. 잠시 후 새로고침해 주세요.</div>';
      return;
    }

    renderWeeksNav();
    renderEditionBanner();
    renderChips();
    renderProgress();
    renderCards();
    pullRemoteStatuses(false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
