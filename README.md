# GrowLiteDirt

Game dunia blok 2D multiplayer dengan struktur modular dan akses berdasarkan role.

## Jalankan

```bash
npm install
npm start
```

Buka `http://localhost:3000` atau `http://IP-TERMUX:3000`.

## Role

- **Player**: bergerak, membangun, menghapus blok, chat global
- **Mod**: semua hak player ditambah `/kick`, `/clearchat`
- **Dev**: semua hak mod ditambah `/resetworld`, `/setrole`

Role ditentukan dengan variabel lingkungan:

```bash
MODERATORS="id-mod-1,id-mod-2" DEVELOPERS="id-dev-1" npm start
```

## Perintah

```text
/help
/who
/me <pesan>
/kick <nama-pemain>
/clearchat
/resetworld
/setrole <nama-pemain> player|mod|dev
```
