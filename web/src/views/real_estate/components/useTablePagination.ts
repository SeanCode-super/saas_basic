import { computed, ref, watch, type ComputedRef, type Ref } from "vue";

export function useClientPagination<T>(
  source: Ref<T[]> | ComputedRef<T[]> | (() => T[]),
  defaultSize = 20
) {
  const page = ref(1);
  const size = ref(defaultSize);

  const allRows = computed<T[]>(() => {
    const val = typeof source === "function" ? source() : source.value;
    return Array.isArray(val) ? val : [];
  });

  const total = computed(() => allRows.value.length);

  watch([total, size], ([newTotal, newSize]) => {
    const maxPage = Math.max(1, Math.ceil(newTotal / Math.max(1, newSize)));
    if (page.value > maxPage) {
      page.value = maxPage;
    }
  });

  const pagedRows = computed<T[]>(() => {
    const start = (page.value - 1) * size.value;
    return allRows.value.slice(start, start + size.value);
  });

  function reset() {
    page.value = 1;
  }

  return {
    page,
    size,
    total,
    pagedRows,
    reset
  };
}
