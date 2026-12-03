<template>
  <div class="screen">
    <TopBar @back="back"><Steps v-if="!fromSettings" :step="3" /></TopBar>

    <template v-if="session.employeeOrgs.length">
      <div class="flex flex-col gap-2">
        <h1 class="h1">Выберите организацию</h1>
        <p class="lead">{{ firstName }}, вы состоите в нескольких организациях. Сменить организацию можно потом в настройках.</p>
      </div>
      <div class="flex flex-col gap-2.5">
        <button v-for="o in session.employeeOrgs" :key="o.id" type="button" class="flex items-center gap-3.5 p-3.5 rounded-2xl border border-line bg-white text-left font-[inherit] text-ink" @click="pick(o)">
          <OrgMark :org="o" :size="48" />
          <span class="flex-1 flex flex-col"><span class="font-semibold text-[17px]">{{ o.name }}</span><span class="text-muted text-sm">Сотрудник</span></span>
          <ChevronRight :size="22" class="text-quiet" />
        </button>
        <div v-for="o in panelOrgs" :key="o.id" aria-disabled="true" class="flex items-center gap-3.5 p-3.5 rounded-2xl border border-line bg-soft-2 opacity-70">
          <OrgMark :org="o" :size="48" />
          <span class="flex-1 flex flex-col"><span class="font-semibold text-[17px]">{{ o.name }}</span><span class="text-muted text-sm">{{ ROLE_LABEL[o.role] }} · только веб-панель</span></span>
        </div>
      </div>
      <p class="m-0 text-muted text-sm">Если организация одна, этот шаг пропускается.</p>
    </template>

    <template v-else>
      <div class="flex flex-col items-center text-center gap-3 pt-10">
        <span class="w-20 h-20 rounded-full bg-soft flex items-center justify-center"><Building2 :size="36" class="text-muted" /></span>
        <h1 class="h1">{{ panelOrgs.length ? 'Здесь нечего открыть' : 'Пока нет организаций' }}</h1>
        <p class="lead">{{ panelOrgs.length
          ? 'Во всех ваших организациях у вас роль без смен и маршрутов, например «Оператор». Работайте в веб-панели в браузере. Приложение нужно для роли «Сотрудник».'
          : `Учётная запись ${session.user?.email || ''} есть, но вы не состоите ни в одной организации. Попросите оператора компании прислать приглашение на эту почту.` }}</p>
      </div>
      <div class="mt-auto flex flex-col gap-2.5">
        <BusyButton :busy="busy" busy-label="Проверяем…" @click="recheck">Проверить ещё раз</BusyButton>
        <button type="button" class="btn" @click="logout">Выйти из учётной записи</button>
      </div>
    </template>
  </div>
</template>

<script setup>
// Шаг 3 из 3: выбор организации. Организации с ролью панели показаны неактивными.
import { ref, computed, onMounted } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { ChevronRight, Building2 } from 'lucide-vue-next';
import TopBar from '../components/TopBar.vue';
import Steps from '../components/Steps.vue';
import OrgMark from '../components/OrgMark.vue';
import BusyButton from '../components/BusyButton.vue';
import { useSession } from '../stores/session.js';
import { useShift } from '../stores/shift.js';
import { ROLE_LABEL } from '../lib/format.js';

const router = useRouter();
const route = useRoute();
const session = useSession();
const sh = useShift();
const busy = ref(false);
const fromSettings = computed(() => !!route.query.switch);

const panelOrgs = computed(() => session.orgs.filter((o) => o.role !== 'employee' && o.status === 'active'));
const firstName = computed(() => (session.user?.name || '').split(' ')[0] || 'Здравствуйте');

onMounted(() => {
  if (!fromSettings.value && session.employeeOrgs.length === 1) pick(session.employeeOrgs[0]);
});

async function pick(o) {
  if (session.orgId !== o.id) sh.reset();
  await session.chooseOrg(o.id);
  router.replace('/');
}

async function recheck() {
  busy.value = true;
  await session.refresh();
  busy.value = false;
  if (session.employeeOrgs.length === 1) pick(session.employeeOrgs[0]);
}

async function logout() {
  await session.logout();
  sh.reset();
  router.replace('/login');
}

function back() {
  if (fromSettings.value) router.back();
  else logout();
}
</script>
