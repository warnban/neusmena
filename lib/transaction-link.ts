export const TX_FOCUS_PARAM = "tx";

/** Ссылка на транзакцию в «Отчёты → Транзакции»: строка будет найдена и подсвечена. */
export function transactionHref(txId: string): string {
  return `/reports?tab=transactions&${TX_FOCUS_PARAM}=${encodeURIComponent(txId)}`;
}
