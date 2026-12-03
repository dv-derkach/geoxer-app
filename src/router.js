import { createRouter, createWebHashHistory } from 'vue-router';
import { useSession } from './stores/session.js';

// Hash-история: в Capacitor приложение открывается как файл index.html,
// перезагрузка страницы не должна терять экран.
const routes = [
  { path: '/', name: 'home', component: () => import('./views/HomeView.vue'), meta: { auth: true, org: true } },
  { path: '/consent', name: 'consent', component: () => import('./views/ConsentView.vue'), meta: { auth: true, org: true } },
  { path: '/settings', name: 'settings', component: () => import('./views/SettingsView.vue'), meta: { auth: true } },
  { path: '/profile', name: 'profile', component: () => import('./views/ProfileView.vue'), meta: { auth: true } },
  { path: '/orgs', name: 'orgs', component: () => import('./views/OrgsView.vue'), meta: { auth: true } },
  { path: '/server', name: 'server', component: () => import('./views/ServerView.vue') },
  { path: '/login', name: 'login', component: () => import('./views/LoginView.vue'), meta: { server: true } },
  { path: '/reset', name: 'reset', component: () => import('./views/ResetView.vue'), meta: { server: true } },
  { path: '/join', name: 'join', component: () => import('./views/JoinView.vue') },
  { path: '/:pathMatch(.*)*', redirect: '/' }
];

export const router = createRouter({ history: createWebHashHistory(), routes });

router.beforeEach((to) => {
  const s = useSession();
  if ((to.meta.server || to.meta.auth) && !s.server) return '/server';
  if (to.meta.auth && !s.signedIn) return '/login';
  if (to.meta.org && !s.orgId) return '/orgs';
  if ((to.name === 'login' || to.name === 'server') && s.signedIn && !to.query.address) return s.orgId ? '/' : '/orgs';
  return true;
});
