// ==UserScript==
// @name         Gemini Enterprise - Auto Scroll & Chat Cleaner
// @namespace    http://tampermonkey.net/
// @version      7.0
// @description  เลื่อนลงอัตโนมัติเมื่อกด Enter + หยุดเองเมื่อเลื่อนเมาส์ขึ้น + ซ่อนแชทเก่าเหลือ 3 รอบล่าสุด
// @match        *://*vertexaisearch.cloud.google/*
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    if (window.top !== window.self) return;
    if (location.href.indexOf('vertexaisearch') === -1) return;

    const KEEP_LAST_TURNS = 3;

    let scrollTimer = null;
    let cleanTimer = null;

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

    // ปุ่มที่ 2: Auto ซ่อนแชทเก่า
    const cleanBtn = document.createElement('button');
    cleanBtn.textContent = '🧹 Auto ลบแชทเก่า: ปิด (แสดงครบทั้งหมด)';
    Object.assign(cleanBtn.style, {
        position: 'fixed',
        bottom: '72px',
        right: '24px',
        zIndex: '2147483647',
        padding: '10px 16px',
        borderRadius: '8px',
        border: 'none',
        background: '#4b5563',
        color: '#ffffff',
        cursor: 'pointer',
        fontSize: '13px',
        fontWeight: 'bold',
        fontFamily: 'sans-serif',
        boxShadow: '0 4px 12px rgba(0,0,0,0.35)'
    });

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

    scrollBtn.addEventListener('click', () => {
        if (scrollTimer) {
            stopScroll();
        } else {
            startScroll();
        }
    });

    // หยุดเลื่อนอัตโนมัติทันที เมื่อหมุนลูกกลิ้งเมาส์ขึ้น
    window.addEventListener('wheel', (e) => {
        if (scrollTimer && e.deltaY < 0) {
            stopScroll();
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
    // 2. ระบบซ่อนแชทเก่า เหลือ 3 รอบล่าสุด (div.turn[data-turn-id])
    // =========================================================
    function cleanOldTurns() {
        const turns = querySelectorAllDeep('div.turn[data-turn-id]');
        if (turns.length === 0) {
            updateCleanBtnUI(0, 0);
            return;
        }

        const keepStartIndex = Math.max(0, turns.length - KEEP_LAST_TURNS);
        let hiddenCount = 0;

        for (let i = 0; i < turns.length; i++) {
            const turnEl = turns[i];
            if (i < keepStartIndex) {
                if (turnEl.style.display !== 'none') {
                    turnEl.style.setProperty('display', 'none', 'important');
                }
                hiddenCount++;
            } else {
                if (turnEl.style.display === 'none') {
                    turnEl.style.removeProperty('display');
                }
            }
        }

        updateCleanBtnUI(hiddenCount, turns.length - hiddenCount);
    }

    function restoreAllTurns() {
        const turns = querySelectorAllDeep('div.turn[data-turn-id]');
        for (const turnEl of turns) {
            if (turnEl.style.display === 'none') {
                turnEl.style.removeProperty('display');
            }
        }
    }

    function updateCleanBtnUI(hiddenCount = 0, visibleCount = KEEP_LAST_TURNS) {
        if (cleanTimer) {
            cleanBtn.textContent = `🧹 Auto ลบแชทเก่า: เปิด (ซ่อน ${hiddenCount} / เหลือ ${visibleCount})`;
            cleanBtn.style.background = '#059669';
        } else {
            cleanBtn.textContent = '🧹 Auto ลบแชทเก่า: ปิด (แสดงครบทั้งหมด)';
            cleanBtn.style.background = '#4b5563';
        }
    }

    cleanBtn.addEventListener('click', () => {
        if (cleanTimer) {
            clearInterval(cleanTimer);
            cleanTimer = null;
            restoreAllTurns();
            updateCleanBtnUI();
            return;
        }
        cleanOldTurns();
        cleanTimer = setInterval(cleanOldTurns, 1200);
    });

    const mountButtons = () => {
        if (document.body) {
            if (!document.body.contains(scrollBtn)) document.body.appendChild(scrollBtn);
            if (!document.body.contains(cleanBtn)) document.body.appendChild(cleanBtn);
        }
    };

    if (document.body) {
        mountButtons();
    } else {
        window.addEventListener('DOMContentLoaded', mountButtons);
    }
    setInterval(mountButtons, 1000);
})();
