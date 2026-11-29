export type Crumb = { label: string; href: string };

type NestedTab = {
  param: string;
  fallback: string;
  labels: Record<string, string>;
};

type SectionTabs = {
  param: string;
  fallback: string;
  labels: Record<string, string>;
  nested?: Record<string, NestedTab>;
};

type Section = {
  label: string;
  tabs?: SectionTabs;
};

const HOME = { label: "Смена", href: "/dashboard" };

const SECTIONS: Record<string, Section> = {
  "/bookings": { label: "Бронирования" },
  "/instructions": { label: "Инструкции" },
  "/tasks": {
    label: "Задачи",
    tabs: {
      param: "tab",
      fallback: "active",
      labels: {
        active: "Активные",
        mine: "Мои",
        overdue: "Просроченные",
        done: "Выполнено сегодня",
      },
    },
  },
  "/guests": { label: "Гости" },
  "/organizations": { label: "Организации" },
  "/refunds": { label: "Возвраты" },
  "/rooms": { label: "Номерной фонд" },
  "/channels": { label: "Каналы" },
  "/reports": {
    label: "Отчёты",
    tabs: {
      param: "tab",
      fallback: "analytics",
      labels: {
        analytics: "Аналитика",
        revenue: "Срез по выручке",
        finance: "Финансы",
        shift: "Пересменка",
        daily: "Ежедневный",
        salaries: "Зарплаты",
        transactions: "Транзакции",
      },
      nested: {
        analytics: {
          param: "view",
          fallback: "comparison",
          labels: { comparison: "Сравнение", overview: "Обзор" },
        },
        salaries: {
          param: "pay",
          fallback: "salary",
          labels: { salary: "Зарплата", bonus: "Премии", receipts: "Чеки" },
        },
      },
    },
  },
  "/schedule": {
    label: "График работы",
    tabs: {
      param: "tab",
      fallback: "days",
      labels: { days: "По дням", people: "По людям" },
    },
  },
  "/housekeeping": {
    label: "Уборка",
    tabs: {
      param: "tab",
      fallback: "today",
      labels: { today: "Сегодня", beds: "Койки" },
    },
  },
  "/linen-control": { label: "Контроль белья" },
  "/handbook": { label: "Памятка" },
  "/incidents": { label: "Происшествия" },
  "/notes": {
    label: "Заметки",
    tabs: {
      param: "tab",
      fallback: "tables",
      labels: { tables: "Таблицы", cards: "Карточки" },
    },
  },
  "/settings": {
    label: "Настройки",
    tabs: {
      param: "tab",
      fallback: "hotel",
      labels: {
        hotel: "Отели",
        staff: "Сотрудники",
        finance: "Финансы",
        system: "Система",
      },
    },
  },
};

function withQuery(href: string, query: URLSearchParams): string {
  const q = query.toString();
  return q ? `${href}?${q}` : href;
}

/** Путь от «Смены» до текущей вкладки. Последний элемент — текущий экран. */
export function sectionTrail(pathname: string, search: URLSearchParams): Crumb[] {
  if (pathname === "/dashboard" || pathname === "/") return [];

  const section = SECTIONS[pathname];
  if (!section) return [HOME];

  const crumbs: Crumb[] = [HOME, { label: section.label, href: pathname }];
  const tabs = section.tabs;
  if (!tabs) return crumbs;

  const raw = search.get(tabs.param);
  const tab = raw && tabs.labels[raw] ? raw : tabs.fallback;
  const tabQuery = new URLSearchParams();
  if (tab !== tabs.fallback) tabQuery.set(tabs.param, tab);

  if (tab !== tabs.fallback) {
    crumbs.push({ label: tabs.labels[tab]!, href: withQuery(pathname, tabQuery) });
  }

  const nested = tabs.nested?.[tab];
  if (nested) {
    const rawNested = search.get(nested.param);
    const view = rawNested && nested.labels[rawNested] ? rawNested : nested.fallback;
    if (view !== nested.fallback) {
      const query = new URLSearchParams(tabQuery);
      query.set(nested.param, view);
      crumbs.push({ label: nested.labels[view]!, href: withQuery(pathname, query) });
    }
  }

  return crumbs;
}

/** Короткое имя экрана по адресу: вкладка, если она открыта, иначе раздел. */
export function placeLabel(href: string): string {
  const [pathname, query = ""] = href.split("?");
  const trail = sectionTrail(pathname || "/", new URLSearchParams(query));
  return trail[trail.length - 1]?.label ?? "Смена";
}
