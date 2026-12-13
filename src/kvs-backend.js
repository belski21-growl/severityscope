// SeverityScope - backend penyimpanan asli (Day 3).
//
// Satu-satunya file yang menyentuh Forge Key-Value Storage. Paket
// @forge/kvs adalah jalur resmi sekarang (export storage dari
// @forge/api sudah deprecated menurut pesan lint Forge CLI 16.1.0).
// Scope yang dibutuhkan: storage:app (ditambah di manifest.yml).
// KVS dipanggil dari backend resolver/action sebagai app, bukan user,
// jadi tidak ada scope tulis Jira yang ditambah.
//
// Semua logika riwayat/umpan balik/pengaturan tinggal di ./storage.js
// yang murni dan bisa diuji dengan mock; file ini hanya menjembatani
// get/set/delete ke KVS.

import kvs from '@forge/kvs';
import { createStore } from './storage.js';

const kvsBackend = {
  async get(key) {
    return kvs.get(key);
  },
  async set(key, value) {
    await kvs.set(key, value);
  },
  async delete(key) {
    await kvs.delete(key);
  },
};

let cachedStore = null;

export function getStore() {
  if (!cachedStore) {
    cachedStore = createStore(kvsBackend);
  }
  return cachedStore;
}
