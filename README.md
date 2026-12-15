<div align="center">

# UniRoute

Локальная панель настройки VPN, split-tunneling и обхода DPI (`zapret` / `AmneziaWG`) для роутеров.

[![OS](https://img.shields.io/badge/OS-Windows%20%7C%20Linux%20%7C%20macOS-18181B?style=flat-square)]()
[![Node](https://img.shields.io/badge/Node.js-20%2B-EA580C?style=flat-square)]()
[![Stack](https://img.shields.io/badge/Core-sing--box%20%2B%20zapret%20%2B%20AmneziaWG-EA580C?style=flat-square)]()
[![Telegram](https://img.shields.io/badge/Telegram-%40RelaxinVPN-26A5E4?style=flat-square)](https://t.me/RelaxinVPN)

[Запуск](#запуск) · [Режимы и протоколы](#режимы-и-протоколы) · [Роутеры](#роутеры)

</div>

---

## Возможности

- **Готовые конфигурации под прошивку** — генерация `config.json` для `sing-box`, правил маршрутизации и установочных скриптов под выбранный роутер.
- **VPN + zapret на одном роутере** — YouTube и Discord пускаются напрямую через `nfqws` (с обходом метки `0x2`), остальной трафик по спискам идёт в туннель.
- **AmneziaWG (.conf)** — редактор `[Interface]` и `[Peer]`, генерация ключей Curve25519, настройка `Jc / S1 / S2 / H1–H4` и CPS `I1–I5` (AWG 1.5), импорт и выгрузка `.conf`.
- **Логи и установка по SSH** — проверка доступности узла, ссылки подписки, SSH-доступа, определение прошивки и установка прямо из панели.

---

## Схема маршрутизации

```text
Устройства в локальной сети
   │
   ├───► Сайты .ru и банки ────────────────► Напрямую через провайдера
   ├───► YouTube / Discord (zapret) ───────► Обход DPI без VPN
   └───► Остальные списки доменов ─────────► sing-box (VLESS / WG / AWG / Hy2)
```

---

## Режимы и протоколы

### Профили

| Профиль | Описание |
| :--- | :--- |
| **Базовый** | Обычный VPN без `zapret`, блокировки QUIC и Kill-Switch |
| **VPN + zapret** | YouTube и Discord через `nfqws`, остальное в VPN; при падении VPS трафик идёт напрямую |
| **Строгий Kill-Switch** | Блокирует внешний трафик при разрыве VPN-туннеля |

### Протоколы

- **VLESS + Reality** — маскировка под HTTPS.
- **AmneziaWG** — WireGuard с обфускацией (AWG 1.0 и 1.5 CPS).
- **WireGuard** — минимальная нагрузка на процессор роутера.
- **Hysteria2** — на базе QUIC для каналов с потерями пакетов.

---

## Запуск

Требуется **[Node.js 20+](https://nodejs.org/)**. Для установки на роутер из интерфейса в системе должен быть `ssh`.

### Windows
1. Скачайте или склонируйте репозиторий.
2. Запустите `start.bat` — скрипт при необходимости запросит права администратора, поставит пакеты и откроет `http://localhost:3000`.

### Linux / macOS
```bash
chmod +x start.sh
./start.sh
```

<details>
<summary>Ручной запуск через npm</summary>

```bash
npm install
npm run dev
```

Сборка для продакшена:
```bash
npm run build
npm start
```

</details>

---

## Роутеры

| Платформа | Адаптер | Мин. RAM |
| :--- | :--- | :--- |
| **OpenWrt / ImmortalWrt / GL.iNet** | `adapters/openwrt.sh` (`fw4` / `nftables` + `procd`) | 128 MB |
| **Keenetic OS (NDMS)** | `adapters/keenetic.sh` (Entware `/opt` + `netfilter.d`) | 128 MB |
| **MikroTik RouterOS v7+** | `adapters/mikrotik.rsc` (WireGuard / OCI-контейнер через `veth`) | 128 MB |
| **Asuswrt-Merlin** | `adapters/merlin.sh` (`/jffs/scripts`: `nat-start`, `firewall-start`) | 256 MB |
| **Padavan** | `adapters/padavan.sh` (Entware без тяжёлых GeoIP-баз) | 64 MB |
| **OPNsense / pfSense** | `adapters/freebsd.sh` (FreeBSD `pf`) | 1024 MB |
| **DD-WRT / FreshTomato** | `adapters/ddwrt.sh` (NVRAM + Entware) | 128 MB |
| **Стоковый роутер (без SSH)** | `adapters/sidecar-compose.yml` (шлюз на Raspberry Pi / мини-ПК) | 256 MB |

<details>
<summary>Содержимое архива «Экспорт .zip»</summary>

- `core/config.json` — конфигурация `sing-box` с серверами, DNS и правилами маршрутизации;
- `core/sub-sync.sh` — скрипт обновления подписки по расписанию;
- `adapters/*` — скрипты под поддерживаемые прошивки;
- `adapters/amneziawg.conf` — конфиг AmneziaWG (добавляется, если секция включена).

</details>

---

<div align="center">

**RelaxinVPN** · [Telegram](https://t.me/RelaxinVPN) · [Поддержка @Relaxinsupp](https://t.me/Relaxinsupp)

</div>
