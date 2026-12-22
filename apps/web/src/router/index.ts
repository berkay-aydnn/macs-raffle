import { createRouter, createWebHistory } from 'vue-router';
import HomePage from '../pages/HomePage.vue';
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
    { path: '/', name: 'home', component: HomePage, meta: { public: true } },
    {
      path: '/giris',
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
      path: '/etkinlik/:id/hazirlik',
      name: 'setup',
      component: () => import('../pages/SetupPage.vue'),
      props: true,
      meta: { title: 'Hazırlık' },
    },
    {
      path: '/etkinlik/:id/cekilis',
      name: 'draw',
      component: () => import('../pages/DrawPage.vue'),
      props: true,
      meta: { title: 'Çekiliş', bare: true },
    },
    {
      path: '/etkinlik/:id/sonuclar',
      name: 'results',
      component: () => import('../pages/ResultsPage.vue'),
      props: true,
      meta: { title: 'Sonuçlar' },
    },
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
  if (to.name === 'presentation' || to.name === 'demo') return true;
  await loadUser();
  if (!to.meta.public && !user.value) return { name: 'login', query: { devam: to.fullPath } };
  if (to.name === 'login' && user.value) return { name: 'home' };
  return true;
});
router.afterEach((to) => {
  document.title = to.meta.title
    ? `${to.meta.title} | MACS Çekiliş`
    : 'MACS Çekiliş | ESOGÜ Matematik ve Bilgisayar Bilimleri';
});
