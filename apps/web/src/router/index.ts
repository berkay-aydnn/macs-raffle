import { createRouter, createWebHistory } from 'vue-router';
import { onSessionEnd } from '../lib/api.ts';
import { loadUser, user } from '../lib/session.ts';

declare module 'vue-router' {
  interface RouteMeta {
    title?: string;
    public?: boolean;
    /** Full-screen page without the site header and footer. */
    bare?: boolean;
  }
}

export const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: (_to, _from, saved) => saved ?? { top: 0 },
  routes: [
    {
      path: '/',
      name: 'welcome',
      component: () => import('../pages/WelcomePage.vue'),
      meta: { public: true, bare: true },
    },
    // The address inside the QR code. Keep it short and never change it: posters are printed.
    {
      path: '/katil/:code',
      name: 'join',
      component: () => import('../pages/JoinPage.vue'),
      props: true,
      meta: { public: true, bare: true, title: 'Katıl' },
    },
    {
      path: '/admin',
      name: 'admin',
      component: () => import('../pages/AdminPage.vue'),
      meta: { title: 'Yönetim' },
    },
    {
      path: '/admin/giris',
      name: 'login',
      component: () => import('../pages/LoginPage.vue'),
      meta: { public: true, title: 'Giriş' },
    },
    {
      path: '/demo',
      name: 'demo',
      component: () => import('../pages/DemoPage.vue'),
      meta: { public: true, bare: true, title: 'Demo' },
    },
    // DRAFT and READY events: details, participants, prizes, review on one stepper page (?adim=)
    {
      path: '/admin/etkinlik/:id/hazirlik',
      name: 'setup',
      component: () => import('../pages/SetupPage.vue'),
      props: true,
      meta: { title: 'Hazırlık' },
    },
    {
      path: '/admin/etkinlik/:id/cekilis',
      name: 'draw',
      component: () => import('../pages/DrawPage.vue'),
      props: true,
      meta: { title: 'Çekiliş', bare: true },
    },
    {
      path: '/admin/etkinlik/:id/sonuclar',
      name: 'results',
      component: () => import('../pages/ResultsPage.vue'),
      props: true,
      meta: { title: 'Sonuçlar' },
    },
    {
      path: '/admin/etkinlik/:id/qr',
      name: 'qr',
      component: () => import('../pages/QrPage.vue'),
      props: true,
      meta: { title: 'QR kayıt', bare: true },
    },
    // Addresses before /admin existed.
    { path: '/giris', redirect: '/admin/giris' },
    { path: '/etkinlik/:rest(.*)', redirect: (to) => `/admin${to.path}` },
    {
      path: '/presentation/:id',
      name: 'presentation',
      component: () => import('../pages/PresentationPage.vue'),
      props: true,
      meta: { public: true, bare: true, title: 'Sunum' },
    },
    {
      path: '/:rest(.*)*',
      name: 'not-found',
      component: () => import('../pages/NotFoundPage.vue'),
      meta: { public: true, title: 'Sayfa bulunamadı' },
    },
  ],
});

router.beforeEach(async (to) => {
  // Phones and projectors have no session to load.
  if (['welcome', 'join', 'presentation', 'demo'].includes(String(to.name))) return true;
  await loadUser();
  if (!to.meta.public && !user.value) return { name: 'login', query: { devam: to.fullPath } };
  if (to.name === 'login' && user.value) return { name: 'admin' };
  return true;
});
// A session can end in an open tab: sign in again, then come back to the same page.
onSessionEnd(() => {
  user.value = null;
  const { name, fullPath } = router.currentRoute.value;
  if (name !== 'login') void router.push({ name: 'login', query: { devam: fullPath } });
});
router.afterEach((to) => {
  document.title = to.meta.title
    ? `${to.meta.title} | MACS Çekiliş`
    : 'MACS Çekiliş | ESOGÜ Matematik ve Bilgisayar Bilimleri';
});
