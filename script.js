// ==UserScript==
// @name         Gemini Enterprise - Auto Scroll & Chat Cleaner
// @namespace    http://tampermonkey.net/
// @version      6.0
// @description  ปุ่มเลื่อนลงล่างอัตโนมัติ (div.chat-mode-scroller) + Auto ซ่อน div.turn[data-turn-id] เหลือ 3 รอบล่าสุด
// @match        *://*vertexaisearch.cloud.google/*
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    if (window.top !== window.self) return;
    if (location.href.indexOf('vertexaisearch') === -1) return;

    const KEEP_LAST_TURNS = 3; // จำนวนรอบแชท (div.turn) ล่าสุดที่ต้องการเหลือไว้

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

    // ปุ่มที่ 2: Auto ซ่อนแชทเก่า (div.turn)
    const cleanBtn = document.createElement('button');
    cleanBtn.textContent = '🧹 Auto ลบแชทเก่า: ปิด (เหลือ ' + KEEP_LAST_TURNS + ' รอบ)';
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

    // =========================================================
    // ฟังก์ชันค้นหา Element ทะลุทุกชั้น #shadow-root
    // =========================================================
    function querySelectorAllDeep(selector, root = document) {
        const results = [];

        const walk = (node) => {
            if (!node) return;
            if (node.querySelectorAll) {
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
            }
        };

        walk(root);
        return results;
    }

    // =========================================================
    // 1. ระบบเลื่อนลงล่างสุด (จับ div.chat-mode-scroller โดยตรง!)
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
        // สำรองกรณีหน้าจออยู่ในโหมด Full-page scroll
        window.scrollTo({
            top: document.documentElement.scrollHeight,
            behavior: 'smooth'
        });
    }

    function stopScroll() {
        clearInterval(scrollTimer);
        scrollTimer = null;
        scrollBtn.textContent = '⬇️ เลื่อนลงล่าง';
        scrollBtn.style.background = '#2563eb';
    }

    scrollBtn.addEventListener('click', () => {
        if (scrollTimer) {
            stopScroll();
            return;
        }
        scrollBtn.textContent = '⏹️ หยุดเลื่อน';
        scrollBtn.style.background = '#dc2626';

        scrollChatToBottom();
        scrollTimer = setInterval(scrollChatToBottom, 700);
    });

    // =========================================================
    // 2. ระบบซ่อนแชทเก่า จับ div.turn[data-turn-id] โดยตรง 100%!
    // =========================================================
    function cleanOldTurns() {
        // จับ <div class="turn" data-turn-id="..."> ใน ucs-conversation -> #shadow-root -> div.main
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
                // รอบเก่าเกิน 3 รอบล่าสุด -> ซ่อนและตัดการคำนวณ Layout ทันทีเพื่อความลื่น
                if (turnEl.style.display !== 'none') {
                    turnEl.style.setProperty('display', 'none', 'important');
                }
                hiddenCount++;
            } else {
                // 3 รอบล่าสุด -> แสดงผลตามปกติ
                if (turnEl.style.display === 'none') {
                    turnEl.style.removeProperty('display');
                }
            }
        }

        updateCleanBtnUI(hiddenCount, turns.length - hiddenCount);
    }

    // คืนค่าแสดงแชททั้งหมดเมื่อกดปิดปุ่ม Auto (หรือถ้าอยากให้ซ่อนค้างไว้ก็ปรับได้)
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
            cleanBtn.textContent = `🧹 Auto ลบแชทเก่า: ปิด (แสดงครบทั้งหมด)`;
            cleanBtn.style.background = '#4b5563';
        }
    }

    cleanBtn.addEventListener('click', () => {
        if (cleanTimer) {
            clearInterval(cleanTimer);
            cleanTimer = null;
            restoreAllTurns(); // กดปิดปุ๊บ เรียกแชทเก่ากลับมาดูได้ทันทีโดยไม่ต้องรีเฟรช!
            updateCleanBtnUI();
            return;
        }
        cleanOldTurns();
        cleanTimer = setInterval(cleanOldTurns, 1200);
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && scrollTimer) stopScroll();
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
