<div align="center">

<img src=".github/logo.svg" width="96" height="96" alt="">

# Trolll Dialog Builder

**Диалоги и квесты NPC для R2 Online: пишет и проверяет ваш ИИ-помощник**

[![Version](https://img.shields.io/github/v/release/trolll-org/dialog-builder?style=flat-square&labelColor=30363d&color=588157&label=version)](https://github.com/trolll-org/dialog-builder/releases/latest)
[![Tests](https://img.shields.io/github/actions/workflow/status/trolll-org/dialog-builder/test.yml?branch=main&style=flat-square&labelColor=30363d&label=tests)](https://github.com/trolll-org/dialog-builder/actions/workflows/test.yml)
[![CodeQL](https://img.shields.io/github/check-runs/trolll-org/dialog-builder/main?nameFilter=Analyze%20%28javascript-typescript%29&style=flat-square&labelColor=30363d&label=CodeQL)](https://github.com/trolll-org/dialog-builder/actions/workflows/github-code-scanning/codeql)
[![License: GPL-3.0](https://img.shields.io/github/license/trolll-org/dialog-builder?style=flat-square&labelColor=30363d&color=588157)](LICENSE)

[![скилл для: Claude Code](https://img.shields.io/badge/%D1%81%D0%BA%D0%B8%D0%BB%D0%BB%20%D0%B4%D0%BB%D1%8F-Claude%20Code-588157?style=flat-square&labelColor=30363d&logo=claude&logoColor=white)](#установка)
[![сеть: не использует](https://img.shields.io/badge/%D1%81%D0%B5%D1%82%D1%8C-%D0%BD%D0%B5%20%D0%B8%D1%81%D0%BF%D0%BE%D0%BB%D1%8C%D0%B7%D1%83%D0%B5%D1%82-588157?style=flat-square&labelColor=30363d)](#что-он-делает-на-вашем-компьютере)
[![зависимости: 0](https://img.shields.io/badge/%D0%B7%D0%B0%D0%B2%D0%B8%D1%81%D0%B8%D0%BC%D0%BE%D1%81%D1%82%D0%B8-0-588157?style=flat-square&labelColor=30363d)](tests/safety.test.mjs)
[![хуки: нет](https://img.shields.io/badge/%D1%85%D1%83%D0%BA%D0%B8-%D0%BD%D0%B5%D1%82-588157?style=flat-square&labelColor=30363d)](tests/safety.test.mjs)
[![релиз: подписан](https://img.shields.io/badge/%D1%80%D0%B5%D0%BB%D0%B8%D0%B7-%D0%BF%D0%BE%D0%B4%D0%BF%D0%B8%D1%81%D0%B0%D0%BD-588157?style=flat-square&labelColor=30363d)](https://github.com/trolll-org/dialog-builder/attestations)

[English](README.md) · **Русский** · [Редактор в браузере](https://editor.trolll.org/dialog)

</div>

Опишите ИИ-помощнику, что NPC должен говорить и делать. С этим плагином он напишет обе половины диалога **R2 Online**, окно и серверный скрипт, и проверит их до того, как вы что-то поставите на сервер.

> «Охотница Мира, NPC 900001: принести 5 волчьих шкур (предмет 900101), получить 3000 адены, один раз».

На выходе: страница для просмотра, SQL-файл и LangPack с новым окном.

- **Находит то, из-за чего NPC ломаются:** кнопки, которые ничего не делают, несуществующие страницы, опечатки, которые сервер молча читает как 0.
- **Находит дыры в наградах:** перебирает номера меню в разном порядке от лица игрока с пустой сумкой и показывает награды, которые можно взять не заслужив или брать снова и снова.
- **Проходит квест по кликам** за условного игрока: предметы, флаги, страницы.

## Тесты

После каждого изменения все тесты запускаются на девяти машинах. Результаты обновляются сами:

| | Node 22 | Node 24 | Node 26 |
|---|:---:|:---:|:---:|
| **Windows** | [![Windows, Node 22](https://img.shields.io/github/check-runs/trolll-org/dialog-builder/main?nameFilter=test%20%28windows-latest%2C%2022%29&style=flat-square&label=)](https://github.com/trolll-org/dialog-builder/actions/workflows/test.yml) | [![Windows, Node 24](https://img.shields.io/github/check-runs/trolll-org/dialog-builder/main?nameFilter=test%20%28windows-latest%2C%2024%29&style=flat-square&label=)](https://github.com/trolll-org/dialog-builder/actions/workflows/test.yml) | [![Windows, Node 26](https://img.shields.io/github/check-runs/trolll-org/dialog-builder/main?nameFilter=test%20%28windows-latest%2C%2026%29&style=flat-square&label=)](https://github.com/trolll-org/dialog-builder/actions/workflows/test.yml) |
| **Linux** | [![Linux, Node 22](https://img.shields.io/github/check-runs/trolll-org/dialog-builder/main?nameFilter=test%20%28ubuntu-latest%2C%2022%29&style=flat-square&label=)](https://github.com/trolll-org/dialog-builder/actions/workflows/test.yml) | [![Linux, Node 24](https://img.shields.io/github/check-runs/trolll-org/dialog-builder/main?nameFilter=test%20%28ubuntu-latest%2C%2024%29&style=flat-square&label=)](https://github.com/trolll-org/dialog-builder/actions/workflows/test.yml) | [![Linux, Node 26](https://img.shields.io/github/check-runs/trolll-org/dialog-builder/main?nameFilter=test%20%28ubuntu-latest%2C%2026%29&style=flat-square&label=)](https://github.com/trolll-org/dialog-builder/actions/workflows/test.yml) |
| **macOS** | [![macOS, Node 22](https://img.shields.io/github/check-runs/trolll-org/dialog-builder/main?nameFilter=test%20%28macos-latest%2C%2022%29&style=flat-square&label=)](https://github.com/trolll-org/dialog-builder/actions/workflows/test.yml) | [![macOS, Node 24](https://img.shields.io/github/check-runs/trolll-org/dialog-builder/main?nameFilter=test%20%28macos-latest%2C%2024%29&style=flat-square&label=)](https://github.com/trolll-org/dialog-builder/actions/workflows/test.yml) | [![macOS, Node 26](https://img.shields.io/github/check-runs/trolll-org/dialog-builder/main?nameFilter=test%20%28macos-latest%2C%2026%29&style=flat-square&label=)](https://github.com/trolll-org/dialog-builder/actions/workflows/test.yml) |

## Установка

Нужен [Node.js](https://nodejs.org) 22.13 или новее.

> [!TIP]
> **Коротко.** Напишите в Claude Code:
>
> ```
> Установи скилл https://github.com/trolll-org/dialog-builder
> ```

Он скопирует папку `skills/npc-dialog` в `~/.claude/skills/`. Можно скопировать её и самому. Чтобы поставить новую версию, напишите то же ещё раз. Чтобы убрать скилл, удалите папку.

<details>
<summary><b>Плагином,</b> с обновлением через каталог</summary>

```
/plugin marketplace add trolll-org/plugins
/plugin install trolll-dialog-builder@trolll
```

</details>

Выберите что-то одно, вместе они не нужны. Дальше просто попросите сделать NPC или наберите `/npc-dialog` (для плагина `/trolll-dialog-builder:npc-dialog`).

Другой ИИ-агент, который понимает `SKILL.md`: скопируйте ту же папку в его папку скиллов.

## Что он делает на вашем компьютере

| | |
|---|---|
| Читает | папку проекта и файл LangPack клиента (`LangPack.tsv`, `LangPaRU.tsv`), если вы его укажете |
| Пишет | только в `npc-dialogs/` внутри проекта |
| Запускает | одну команду `node … dialog.mjs`; помощник спрашивает перед запуском, если вы сами не разрешили её заранее |
| Сеть | не использует |
| База и клиент | не трогает: вы получаете файлы и ставите их сами |
| Хуки, MCP-серверы, фоновые программы | нет |
| Зависимости, телеметрия, аккаунты, ключи | нет |

Команда запускает Node с флагом `--permission`, поэтому сам Node не даст писать за пределами `npc-dialogs/`.

## Проверьте сами

Чужому плагину для игрового сервера верить на слово не стоит. Этот достаточно мал, чтобы его проверить:

1. **Посмотрите до установки.** `/plugin` показывает, что приносит плагин. Здесь это один скилл, без хуков и MCP-серверов.
2. **Прочитайте.** Инструкции — это [SKILL.md](skills/npc-dialog/SKILL.md) и три коротких справочника. Вся работа с файлами собрана в [files.mjs](skills/npc-dialog/scripts/files.mjs). Сжатого кода нет.
3. **Запустите тесты.** `node --test` в этой папке. [safety.test.mjs](tests/safety.test.mjs) упадёт, если в коде появится обращение к сети, хук, зависимость или скрытый символ.
4. **Спросите своего помощника:** «Прочитай этот репозиторий и скажи, что он может сделать с моим компьютером».
5. **Оставайтесь на проверенной версии.** Каталог указывает на точный коммит, а плагины сторонних каталогов Claude Code сам не обновляет. Скопированный скилл будет последней версией на день установки и не изменится, пока вы его не замените.

Чего мы обещать не можем, тоже записано: [SECURITY.md](SECURITY.md).

## Попробовать без ИИ

```
node skills/npc-dialog/scripts/dialog.mjs test skills/npc-dialog/examples/wolf-pelts --trace
node skills/npc-dialog/scripts/dialog.mjs preview skills/npc-dialog/examples/wolf-pelts
```

## Ограничения

- Просмотр приблизительный: шрифты и ширина строк в игре другие.
- Условный игрок не знает ваших таблиц квестов, веса предметов и дропа. Проверьте NPC на тестовом сервере.
- Правила соответствуют серверу и клиенту версии 1602. В более новых слов может быть больше.

## Лицензия

[GPL-3.0-or-later](LICENSE). Пользоваться можно для чего угодно, в том числе на коммерческих серверах. Если передаёте плагин дальше, изменённый или нет, передавайте и исходный код под той же лицензией, сохраняйте указание авторства и отмечайте, что изменили.

Диалоги, которые вы с ним сделали, принадлежат вам: лицензия на них не распространяется, даже если в них вошли части рецептов или примера.

Сделано [Trolll](https://editor.trolll.org). Проект не связан с издателями игры. Файлов игры внутри нет.
