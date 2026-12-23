// ==UserScript==
// @name         Gemini Enterprise - Auto Scroll & Chat Cleaner
// @namespace    http://tampermonkey.net/
// @version      8.0
// @description  เลื่อนลงอัตโนมัติเมื่อถึงท้ายแชท + หยุดเมื่อเลื่อนขึ้น + เลือกจำนวนแชทล่าสุดที่แสดงได้
// @match        *://*vertexaisearch.cloud.google/*
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    if (window.top !== window.self) return;
    if (location.href.indexOf('vertexaisearch') === -1) return;

    let keepLastTurns = 3;

    let scrollTimer = null;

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
    // 1. ระบบเลื่อนลงล่างสุด + เปิดเมื่อกด Enter + หยุดเมื่อเลื่อนเมาส์ขึ้น
    // =========================================================
    function scrollChatToBottom() {
        const scrollers = querySelectorAllDeep('.chat-mode-scroller');
        if (scrollers.length > 0) {
            for (const scroller of scrollers) {
                scroller.scrollTo({
                    top: scroller.scrollHeight,
                    behavior: 'smooth'
                });
            }
            return;
        }
        window.scrollTo({
            top: document.documentElement.scrollHeight,
            behavior: 'smooth'
        });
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
        const scrollTop = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop;
        const scrollHeight = Math.max(
            document.documentElement.scrollHeight,
            document.body.scrollHeight
        );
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

    // เช็กว่าจุดที่พิมพ์เป็นกล่องข้อความแชท (รองรับ Shadow DOM)
    function isEditableTarget(el) {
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

    const mountButtons = () => {
        if (document.body) {
            if (!document.body.contains(scrollBtn)) document.body.appendChild(scrollBtn);
            if (!document.body.contains(cleanControl)) document.body.appendChild(cleanControl);
        }
    };

    if (document.body) {
        mountButtons();
    } else {
        window.addEventListener('DOMContentLoaded', mountButtons);
    }
    setInterval(mountButtons, 1000);
    cleanOldTurns();
    setInterval(cleanOldTurns, 1200);
})();
