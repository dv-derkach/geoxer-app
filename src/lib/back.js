// Кнопка «Назад» Android: сначала закрывает верхний открытый лист,
// и только если листов нет — переходит назад по экранам (App.vue).
const stack = [];

/** Регистрирует обработчик «Назад»; возвращает функцию, которая его убирает. */
export function onBack(fn) {
  stack.push(fn);
  return () => {
    const i = stack.lastIndexOf(fn);
    if (i >= 0) stack.splice(i, 1);
  };
}

/** Вызывает верхний обработчик. false — открытых листов нет. */
export function handleBack() {
  const fn = stack[stack.length - 1];
  if (!fn) return false;
  fn();
  return true;
}
