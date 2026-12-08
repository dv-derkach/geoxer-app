<template>
  <div class="screen bg-soft-2!">
    <TopBar title="Настройки" @back="router.back()" />

    <button type="button" class="flex items-center gap-3.5 p-3.5 rounded-2xl border border-line bg-white text-left font-[inherit] text-ink" @click="router.push('/profile')">
      <Avatar :user="session.user" :size="52" />
      <span class="flex-1 flex flex-col min-w-0"><span class="font-semibold text-[17px] truncate">{{ session.user?.name }}</span><span class="text-muted text-sm">Имя, фото и пароль</span></span>
      <ChevronRight :size="22" class="text-quiet" />
    </button>

    <section>
      <h2 class="group-title">Организации</h2>
      <div class="group">
        <div v-for="o in orgs" :key="o.id" class="row" :class="{ 'opacity-60': locked && o.id !== session.orgId }">
          <OrgMark :org="o" :size="40" />
          <span class="flex-1 flex flex-col min-w-0">
            <span class="font-semibold truncate">{{ o.name }}</span>
            <span class="text-[13px]" :class="o.status !== 'active' ? 'text-danger font-semibold' : 'text-muted'">{{ o.status !== 'active' ? 'Вас исключили из организации' : ROLE_LABEL[o.role] }}</span>
          </span>
          <span v-if="o.id === session.orgId" class="text-ok text-sm font-semibold flex items-center gap-1"><Check :size="16" />Сейчас</span>
          <button v-else-if="o.status === 'active' && o.role === 'employee'" type="button" class="h-9 px-3 rounded-lg border border-line-2 bg-white font-[inherit] text-sm font-semibold" :class="locked ? 'text-muted' : 'text-ink'" :aria-disabled="locked" @click="switchTo(o)">Перейти</button>
        </div>
        <div class="row text-muted text-sm leading-[1.45]">Новая организация появится здесь, когда вы примете приглашение из письма.</div>
      </div>
      <div v-if="locked" role="note" class="alert alert-neutral mt-2.5"><span>Идёт смена в «{{ session.org?.name }}». Чтобы перейти в другую организацию или выйти, сначала завершите смену.</span></div>
    </section>

    <section>
      <h2 class="group-title">Учётная запись</h2>
      <div class="group">
        <div class="row"><span class="flex-1 text-muted">Email</span><span class="font-medium truncate">{{ session.user?.email }}</span></div>
        <div class="row"><span class="flex-1 text-muted">Сервер</span><span class="font-medium truncate">{{ session.serverHost }}</span></div>
      </div>
    </section>

    <section>
      <h2 class="group-title">Приложение</h2>
      <div class="group">
        <div class="row"><span class="flex-1 font-medium">Карта района без сети</span><span class="text-sm text-muted">{{ mapText }}</span></div>
        <div class="row"><span class="flex-1 font-medium">Неотправленные данные</span><span class="text-sm" :class="sh.unsentTotal ? 'text-warn-ink font-semibold' : 'text-muted'">{{ unsentText }}</span></div>
      </div>
    </section>

    <button type="button" class="btn h-[52px] border-line bg-white" :class="locked ? 'text-quiet' : 'text-danger'" :aria-disabled="locked" @click="!locked && (logoutOpen = true)">Выйти из учётной записи</button>
    <p class="m-0 text-center text-faint text-[13px]">Geoxer {{ APP_VERSION }} · данные карты © участники OpenStreetMap</p>

    <Sheet :open="logoutOpen" label="Выйти из учётной записи?" @close="logoutOpen = false">
      <template #head><h2 class="h2">Выйти из учётной записи?</h2></template>
      <p class="m-0 text-ink-2 leading-normal">Вы выйдете из {{ session.user?.email }} на этом телефоне, во всех организациях сразу. Чтобы вернуться, войдите снова с email и паролем.</p>
      <div v-if="sh.unsentTotal" role="alert" class="alert alert-warn"><span>Не отправлены {{ unsentText }}. Если выйти сейчас, они пропадут. Подключитесь к сети и дождитесь отправки.</span></div>
      <template #foot>
        <button type="button" class="btn btn-danger btn-lg" @click="logout">{{ sh.unsentTotal ? 'Выйти и потерять данные' : 'Выйти' }}</button>
        <button type="button" class="btn" @click="logoutOpen = false">Остаться</button>
      </template>
    </Sheet>
  </div>
</template>

<script setup>
// Настройки: профиль, организации (переключение — не во время смены),
// учётная запись, карта без сети, неотправленные данные, выход.
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { ChevronRight, Check } from 'lucide-vue-next';
import TopBar from '../components/TopBar.vue';
import Avatar from '../components/Avatar.vue';
import OrgMark from '../components/OrgMark.vue';
import Sheet from '../components/Sheet.vue';
import { useSession } from '../stores/session.js';
import { useShift } from '../stores/shift.js';
import { ROLE_LABEL, bytes, plural } from '../lib/format.js';
import { APP_VERSION } from '../lib/platform.js';
import { offlineMapInfo } from '../lib/mapdata.js';

const router = useRouter();
const session = useSession();
const sh = useShift();
const logoutOpen = ref(false);
const mapInfo = ref(null);

const locked = computed(() => sh.shift?.status === 'active');
const orgs = computed(() => session.orgs.filter((o) => o.role === 'employee'));

onMounted(async () => {
  session.refresh();
  sh.countUnsent();
  mapInfo.value = await offlineMapInfo();
});

const mapText = computed(() => {
  const b = sh.mapBytes ?? mapInfo.value?.bytes;
  if (b) return 'Сохранена · ' + bytes(b);
  return sh.shift ? 'Сохранится при начале смены' : 'Не сохранена';
});

const unsentText = computed(() => {
  const p = sh.unsent.point || 0;
  const m = (sh.unsent.complete || 0) + (sh.unsent.start || 0) + (sh.unsent.finish || 0);
  if (!p && !m) return 'Всё отправлено';
  const parts = [];
  if (p) parts.push(`${p} ${plural(p, 'точка', 'точки', 'точек')}`);
  if (m) parts.push(`${m} ${plural(m, 'отметка', 'отметки', 'отметок')}`);
  return parts.join(', ') + ' · ждут сети';
});


async function switchTo(o) {
  if (locked.value) return;
  sh.reset();
  await session.chooseOrg(o.id);
  router.replace('/');
}

async function logout() {
  logoutOpen.value = false;
  sh.reset();
  await session.logout();
  router.replace('/login');
}
</script>
