---
title: 第一捲
date: 2026-12-05T14:30+08:00
description: 示範文章 —— 看完寫法就可以刪掉。
# cover: 6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b   # 指定封面；省略時用內文第一張
photos:                                          # 文末以印樣排列的照片（內文已出現的會自動略過）
  - 0a9b8c7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d
  - 3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f
draft: false
---

最簡單的寫法是在 Contact Sheet app 的「文章」裡寫：表單填標題和日期，點照片條就會插入照片。這份範本給想用別的編輯器手寫的人。

日期寫到分鐘並帶時區（`+08:00` 是台灣），網站一律照台灣時間顯示日期。只寫日期（`2026-12-05`）也可以。

照片用 `![說明](photo:照片id)` 插入，id 在 app 的編輯欄按「複製」就拿得到。

![傍晚的路口](photo:6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b)

文字就是一般的 Markdown。要換字型就在 frontmatter 加 `font: serif`（思源宋體）、`kai`（霞鶩文楷）或 `iansui`（芫荽）；字要上色用 <span class="ink-accent">`<span class="ink-accent">`</span>，只有 `ink-accent`、`ink-amber`、`ink-green`、`ink-dim` 四種。照片會自動跳出文字欄寬，下方顯示機身與拍攝參數。

![](photo:7d8e9f0a-1b2c-4d3e-8f4a-5b6c7d8e9f0a)

直幅會自動縮窄。點照片進單張頁面，可以用鍵盤 ← → 翻。用 app 改過表單欄位後，frontmatter 裡的 `#` 註解會被拿掉。
