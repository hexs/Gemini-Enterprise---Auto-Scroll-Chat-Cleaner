// ==UserScript==
// @name         Gemini Enterprise - Auto Scroll & Chat Cleaner
// @namespace    http://tampermonkey.net/
// @version      8.1
// @description  อัปเดต UI แม้สลับแท็บ/ถูกโปรแกรมอื่นทับ + เลื่อนลงเมื่อถึงท้ายแชท + เลือกจำนวนแชทล่าสุดที่แสดงได้
// @match        *://*vertexaisearch.cloud.google/*
// @match        *://*vertexaisearch.cloud.google.com/*
// @match        *://vertexaisearch.cloud.google/*
// @match        *://*.vertexaisearch.cloud.google/*
// @match        *://vertexaisearch.cloud.google.com/*
// @match        *://*.vertexaisearch.cloud.google.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    if (window.top !== window.self) return;
    if (location.href.indexOf('vertexaisearch') === -1) return;

    let keepLastTurns = 3;
    let scrollTimer = null;

    // เก็บตัวเช็กสถานะจริงของหน้าต่างไว้ใช้แยกโหมดการเลื่อนหลังบ้าน
    const origHasFocus = document.hasFocus.bind(document);
    const hiddenDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
    const isActuallyHidden = () => (hiddenDesc && hiddenDesc.get ? hiddenDesc.get.call(document) : false);

    // =========================================================
    // 0. ป้องกันหน้าเว็บหยุดเรนเดอร์ UI เมื่อสลับแท็บหรือถูกโปรแกรมอื่นบัง
    // =========================================================
    try {
        Object.defineProperty(document, 'hidden', { get: () => false, configurable: true });
        Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true });
        Object.defineProperty(document, 'webkitHidden', { get: () => false, configurable: true });
        Object.defineProperty(document, 'webkitVisibilityState', { get: () => 'visible', configurable: true });

        const interceptVisibility = (e) => {
            if (!isActuallyHidden()) {
                cleanOldTurns();
                if (scrollTimer) scrollChatToBottom(true);
            }
            e.stopImmediatePropagation();
        };

        document.addEventListener('visibilitychange', interceptVisibility, true);
        window.addEventListener('visibilitychange', interceptVisibility, true);
        document.addEventListener('webkitvisibilitychange', interceptVisibility, true);
    } catch (err) {
        // ข้ามกรณีเบราว์เซอร์ไม่อนุญาตให้เขียนทับบางค่า
    }

    // ตัวสำรอง requestAnimationFrame เมื่อ Chrome หยุดวาดเฟรมตอนอยู่หลังบ้าน/ถูกบังจอ
    const origRAF = window.requestAnimationFrame.bind(window);
    const origCAF = window.cancelAnimationFrame.bind(window);
    let customRafId = 1000000;
    const rafMap = new Map();

    window.requestAnimationFrame = function (callback) {
        const id = ++customRafId;
        let done = false;

        const nativeId = origRAF((ts) => {
            if (done) return;
            done = true;
            const item = rafMap.get(id);
            if (item && item.timerId) clearTimeout(item.timerId);
            rafMap.delete(id);
            callback(ts);
        });

        const timerId = setTimeout(() => {
            if (done) return;
            done = true;
            origCAF(nativeId);
            rafMap.delete(id);
            callback(performance.now());
        }, 120);

        rafMap.set(id, { nativeId, timerId });
        return id;
    };

    window.cancelAnimationFrame = function (id) {
        const item = rafMap.get(id);
        if (item) {
            origCAF(item.nativeId);
            clearTimeout(item.timerId);
            rafMap.delete(id);
        } else {
            origCAF(id);
        }
    };

    // ปุ่มที่ 1: เลื่อนลงล่างสุด
    const scrollBtn = document.createElement('button');
    scrollBtn.textContent = '⬇️ เลื่อนลงล่าง';
    Object.assign(scrollBtn.style, {
        position: 'fixed',
        bottom: '24px',
        right: '24px',
        zIndex: '2147483647',
        padding: '10px 16px',
        borderRadius: '8px',
        border: 'none',
        background: '#2563eb',
        color: '#ffffff',
        cursor: 'pointer',
        fontSize: '14px',
        fontWeight: 'bold',
        fontFamily: 'sans-serif',
        boxShadow: '0 4px 12px rgba(0,0,0,0.35)'
    });

    // จำนวนรอบแชทล่าสุดที่ต้องการแสดง
    const cleanControl = document.createElement('label');
    cleanControl.textContent = '🧹 แสดงแชทล่าสุด ';
    Object.assign(cleanControl.style, {
        position: 'fixed',
        bottom: '72px',
        right: '24px',
        zIndex: '2147483647',
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '8px 12px',
        borderRadius: '8px',
        background: '#4b5563',
        color: '#ffffff',
        fontSize: '13px',
        fontWeight: 'bold',
        fontFamily: 'sans-serif',
        boxShadow: '0 4px 12px rgba(0,0,0,0.35)'
    });

    const keepTurnsInput = document.createElement('input');
    keepTurnsInput.type = 'number';
    keepTurnsInput.required = true;
    keepTurnsInput.min = '1';
    keepTurnsInput.step = '1';
    keepTurnsInput.value = String(keepLastTurns);
    keepTurnsInput.setAttribute('aria-label', 'จำนวนรอบแชทล่าสุดที่ต้องการแสดง');
    Object.assign(keepTurnsInput.style, {
        width: '56px',
        padding: '4px',
        border: 'none',
        borderRadius: '4px',
        fontSize: '14px',
        textAlign: 'center'
    });

    cleanControl.appendChild(keepTurnsInput);

    // ค้นหา Element ทะลุทุกชั้น #shadow-root
    function querySelectorAllDeep(selector, root = document) {
        const results = [];
        const walk = (node) => {
            if (!node || !node.querySelectorAll) return;
            const matched = node.querySelectorAll(selector);
            for (let i = 0; i < matched.length; i++) {
                results.push(matched[i]);
            }
            const all = node.querySelectorAll('*');
            for (let i = 0; i < all.length; i++) {
                if (all[i].shadowRoot) {
                    walk(all[i].shadowRoot);
                }
            }
        };
        walk(root);
        return results;
    }

    // =========================================================
    // 1. ระบบเลื่อนลงล่างสุด + เปิดเมื่อกด Enter / หมุนลงสุด + หยุดเมื่อหมุนขึ้น
    // =========================================================
    function scrollChatToBottom(forceInstant = false) {
        const useInstant = forceInstant || isActuallyHidden() || !origHasFocus();
        const scrollers = querySelectorAllDeep('.chat-mode-scroller');
        if (scrollers.length > 0) {
            for (const scroller of scrollers) {
                if (useInstant) {
                    scroller.scrollTop = scroller.scrollHeight;
                } else {
                    scroller.scrollTo({
                        top: scroller.scrollHeight,
                        behavior: 'smooth'
                    });
                }
            }
            return;
        }
        if (useInstant) {
            document.documentElement.scrollTop = document.documentElement.scrollHeight;
        } else {
            window.scrollTo({
                top: document.documentElement.scrollHeight,
                behavior: 'smooth'
            });
        }
    }

    function startScroll() {
        scrollChatToBottom();
        if (scrollTimer) return;
        scrollBtn.textContent = '⏹️ หยุดเลื่อน';
        scrollBtn.style.background = '#dc2626';
        scrollTimer = setInterval(scrollChatToBottom, 700);
    }

    function stopScroll() {
        if (!scrollTimer) return;
        clearInterval(scrollTimer);
        scrollTimer = null;
        scrollBtn.textContent = '⬇️ เลื่อนลงล่าง';
        scrollBtn.style.background = '#2563eb';
    }

    function isChatAtBottom() {
        const scrollers = querySelectorAllDeep('.chat-mode-scroller');
        if (scrollers.length > 0) {
            return scrollers.some((scroller) =>
                scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
            );
        }
        const bodyScrollTop = document.body ? document.body.scrollTop : 0;
        const bodyScrollHeight = document.body ? document.body.scrollHeight : 0;
        const scrollTop = window.scrollY || document.documentElement.scrollTop || bodyScrollTop;
        const scrollHeight = Math.max(document.documentElement.scrollHeight, bodyScrollHeight);
        return scrollTop + window.innerHeight >= scrollHeight - 2;
    }

    scrollBtn.addEventListener('click', () => {
        if (scrollTimer) {
            stopScroll();
        } else {
            startScroll();
        }
    });

    // เริ่มเลื่อนอัตโนมัติเมื่อหมุนลงจนถึงท้ายแชท และหยุดเมื่อหมุนขึ้น
    window.addEventListener('wheel', (e) => {
        if (scrollTimer && e.deltaY < 0) {
            stopScroll();
        } else if (!scrollTimer && e.deltaY > 0) {
            setTimeout(() => {
                if (!scrollTimer && isChatAtBottom()) startScroll();
            }, 120);
        }
    }, { capture: true, passive: true });

    // เช็กว่าจุดที่พิมพ์เป็นกล่องข้อความแชท (ข้ามช่องกรอกตัวเลขจำนวนแชท)
    function isEditableTarget(el) {
        if (!el || el === keepTurnsInput || cleanControl.contains(el)) return false;
        let cur = el;
        while (cur && cur !== document) {
            const tag = cur.tagName;
            if (
                tag === 'TEXTAREA' ||
                (tag === 'INPUT' && cur.type !== 'button' && cur.type !== 'checkbox' && cur.type !== 'radio') ||
                cur.isContentEditable ||
                (cur.getAttribute && (
                    cur.getAttribute('contenteditable') === 'true' ||
                    cur.getAttribute('role') === 'textbox'
                ))
            ) {
                return true;
            }
            cur = cur.parentElement || (cur.getRootNode && cur.getRootNode().host) || null;
        }
        return false;
    }

    // ดักการกดปุ่มคีย์บอร์ดใน Capture Phase เพื่อไม่ให้ถูกบล็อกโดย Shadow DOM
    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && scrollTimer) {
            stopScroll();
            return;
        }

        // กด Enter โดยไม่กด Shift ค้างไว้ -> เริ่มเลื่อนลงล่างสุดอัตโนมัติ
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
            const realTarget = (e.composedPath && e.composedPath()[0]) || e.target;
            if (isEditableTarget(realTarget)) {
                setTimeout(startScroll, 120);
            }
        }
    }, true);

    // =========================================================
    // 2. ระบบซ่อนแชทเก่าตามจำนวนรอบล่าสุดที่เลือก (div.turn[data-turn-id])
    // =========================================================
    function cleanOldTurns() {
        const turns = querySelectorAllDeep('div.turn[data-turn-id]');
        if (turns.length === 0) return;

        const keepStartIndex = Math.max(0, turns.length - keepLastTurns);

        for (let i = 0; i < turns.length; i++) {
            const turnEl = turns[i];
            if (i < keepStartIndex) {
                if (turnEl.style.display !== 'none') {
                    turnEl.style.setProperty('display', 'none', 'important');
                }
            } else {
                if (turnEl.style.display === 'none') {
                    turnEl.style.removeProperty('display');
                }
            }
        }
    }

    keepTurnsInput.addEventListener('change', () => {
        if (!keepTurnsInput.reportValidity()) {
            keepTurnsInput.value = String(keepLastTurns);
            return;
        }
        keepLastTurns = keepTurnsInput.valueAsNumber;
        cleanOldTurns();
    });

    // ซิงก์การซ่อนแชทและเลื่อนลงล่างสุดทันทีที่คลิกกลับมาที่หน้าต่างเบราว์เซอร์
    window.addEventListener('focus', () => {
        cleanOldTurns();
        if (scrollTimer) scrollChatToBottom(true);
    });

    const mountButtons = () => {
        if (document.body) {
            if (!document.body.contains(scrollBtn)) document.body.appendChild(scrollBtn);
            if (!document.body.contains(cleanControl)) document.body.appendChild(cleanControl);
        }
    };

    if (document.body) {
        mountButtons();
        cleanOldTurns();
    } else {
        window.addEventListener('DOMContentLoaded', () => {
            mountButtons();
            cleanOldTurns();
        });
    }

    setInterval(mountButtons, 1000);
    setInterval(cleanOldTurns, 1200);
})();
