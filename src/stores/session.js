// Сессия: сервер, учётная запись, организации и выбранная организация.
// На одном телефоне — одна учётная запись на одном сервере (docs/decisions.md, п. 5).
import { defineStore } from 'pinia';
import { api, setServer, setToken, displayServer } from '../lib/api.js';
import { getPref, setPref, removePref } from '../lib/prefs.js';
import { outbox } from '../lib/db.js';
import { resetMapStyle } from '../lib/mapdata.js';

export const useSession = defineStore('session', {
  state: () => ({
    loaded: false,
    server: null, // { url, name }
    token: null,
    user: null,
    orgs: [],
    orgId: null,
    expired: false // сессию завершили на сервере (смена пароля и т. п.)
  }),
  getters: {
    serverHost: (s) => displayServer(s.server?.url),
    signedIn: (s) => !!s.token,
    /** Организации, где у человека роль «Сотрудник» (в них работает приложение). */
    employeeOrgs: (s) => s.orgs.filter((o) => o.role === 'employee' && o.status === 'active'),
    org: (s) => s.orgs.find((o) => o.id === s.orgId) || null
  },
  actions: {
    async init() {
      const server = await getPref('server');
      const token = await getPref('token');
      this.server = server;
      setServer(server?.url || '');
      this.token = token;
      setToken(token);
      this.user = await getPref('user');
      this.orgs = (await getPref('orgs')) || [];
      this.orgId = await getPref('orgId');
      this.loaded = true;
    },

    async setServerInfo(url, info) {
      if (this.server?.url !== url) {
        resetMapStyle();
      }
      this.server = { url, name: info?.name || 'Geoxer' };
      setServer(url);
      await setPref('server', this.server);
    },

    async applyLogin(r) {
      this.token = r.token;
      setToken(r.token);
      this.user = r.user;
      this.orgs = r.orgs || [];
      this.expired = false;
      await setPref('token', r.token);
      await this.save();
      this.autoPickOrg();
    },

    async login(email, password) {
      const r = await api.auth.login(email.trim(), password);
      await this.applyLogin(r);
      return r;
    },

    /** Перечитать профиль и организации (при запуске и в настройках). Без сети — остаются сохранённые. */
    async refresh() {
      if (!this.token) return;
      try {
        const r = await api.auth.session();
        this.user = r.user;
        this.orgs = r.orgs || [];
        await this.save();
        if (this.orgId && !this.employeeOrgs.some((o) => o.id === this.orgId)) {
          // Исключили из организации — выбор нужно сделать заново.
          this.orgId = null;
          await setPref('orgId', null);
        }
        this.autoPickOrg();
      } catch (e) {
        if (e.status === 401) this.expired = true;
      }
    },

    autoPickOrg() {
      if (!this.orgId && this.employeeOrgs.length === 1) {
        this.orgId = this.employeeOrgs[0].id;
        setPref('orgId', this.orgId);
      }
    },

    async chooseOrg(id) {
      this.orgId = id;
      await setPref('orgId', id);
    },

    async setUser(u) {
      this.user = { ...this.user, ...u };
      await setPref('user', this.user);
    },

    async save() {
      await setPref('user', this.user);
      await setPref('orgs', this.orgs);
    },

    /** Выход: на этом телефоне, во всех организациях. Неотправленные данные удаляются. */
    async logout({ keepServer = true } = {}) {
      if (this.token) await api.auth.logout().catch(() => {});
      await outbox.clear().catch(() => {});
      this.token = null;
      setToken(null);
      this.user = null;
      this.orgs = [];
      this.orgId = null;
      this.expired = false;
      await removePref('token');
      await removePref('user');
      await removePref('orgs');
      await removePref('orgId');
      if (!keepServer) {
        this.server = null;
        setServer('');
        await removePref('server');
      }
    }
  }
});
