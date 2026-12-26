"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import OriginalSentenceCard from "@/app/component/OriginalSentenceCard";
import { api, useAccessToken } from "@/lib/api";
import { useI18n } from "@/lib/i18n-client";
import { meaningLanguageName } from "@/lib/languages";
import type { OriginalSentence, Page } from "../../../../types/contents";

const PAGE_SIZE = 20;
const SEARCH_DELAY_MS = 300;
const STUDY_LANGUAGES = [
  { value: "japanese", code: "ja" },
  { value: "english", code: "en" },
];

type Filter = "language" | "workTitle" | "keyword" | "wordId" | "page";

export default function OriginalSentencesPage({
  authToken,
}: {
  authToken: string;
}) {
  useAccessToken(authToken);
  const { t, locale } = useI18n();

  // The query string is the only copy of the filters, so a reload or a shared
  // link shows the same list.
  const searchParams = useSearchParams();
  const language = searchParams.get("language") ?? "";
  const workTitle = searchParams.get("workTitle") ?? "";
  const keyword = searchParams.get("keyword") ?? "";
  const wordId = searchParams.get("wordId") ?? "";
  const page = Math.max(0, parseInt(searchParams.get("page") ?? "0", 10) || 0);

  const [searchText, setSearchText] = useState(keyword);
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [works, setWorks] = useState<string[]>([]);
  const [result, setResult] = useState<Page<OriginalSentence> | null>(null);
  const [failed, setFailed] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  const deletingRef = useRef(false);
  // ids in `flipped` do the opposite of `allShown`
  const [allShown, setAllShown] = useState(false);
  const [flipped, setFlipped] = useState<ReadonlySet<number>>(new Set());

  /** Changing any filter goes back to the first page unless `page` is given. */
  const setFilters = useCallback((changes: Partial<Record<Filter, string>>) => {
    // read the address bar: a debounced search may outlive its render
    const params = new URLSearchParams(window.location.search);
    params.delete("page");
    for (const [name, value] of Object.entries(changes)) {
      if (value) params.set(name, value);
      else params.delete(name);
    }
    const query = params.toString();
    // unlike router.replace, this doesn't render the page on the server again
    window.history.replaceState(
      null,
      "",
      query ? `?${query}` : window.location.pathname,
    );
  }, []);

  const handleSearch = (value: string) => {
    setSearchText(value);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(
      () => setFilters({ keyword: value.trim() }),
      SEARCH_DELAY_MS,
    );
  };
  useEffect(() => () => clearTimeout(searchTimer.current), []);

  useEffect(() => {
    const controller = new AbortController();
    api
      .get<string[]>("/original-sentences/works", {
        params: { language: language || undefined },
        signal: controller.signal,
      })
      .then(({ data }) => setWorks(data))
      .catch((error) => {
        // the list itself still works without this filter
        if (!controller.signal.aborted) {
          console.error("Failed to fetch work titles:", error);
        }
      });
    return () => controller.abort();
  }, [language, reloadCount]);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    api
      .get<Page<OriginalSentence>>("/original-sentences", {
        params: {
          language: language || undefined,
          workTitle: workTitle || undefined,
          wordId: wordId || undefined,
          keyword: keyword || undefined,
          page,
          size: PAGE_SIZE,
        },
        signal: controller.signal,
      })
      .then(({ data }) => {
        // deleting the last line of the last page removes the page itself
        if (data.content.length === 0 && page > 0) {
          const lastPage = Math.max(0, Math.min(page, data.totalPages) - 1);
          setFilters({ page: lastPage ? String(lastPage) : "" });
          return;
        }
        setResult(data);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error("Failed to fetch subtitle lines:", error);
        setResult(null);
        setFailed(true);
      });
    return () => controller.abort();
  }, [language, workTitle, wordId, keyword, page, reloadCount, setFilters]);

  const showAll = (shown: boolean) => {
    setAllShown(shown);
    setFlipped(new Set());
  };

  const toggleTranslation = (id: number) =>
    setFlipped((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const handleDelete = async (id: number) => {
    if (deletingRef.current || !window.confirm(t("confirmDeleteLine"))) return;
    deletingRef.current = true;
    try {
      await api.delete(`/original-sentences/${id}`);
      setReloadCount((count) => count + 1);
    } catch (error) {
      console.error("Failed to delete the line:", error);
      alert(t("lineDeleteFailed"));
    } finally {
      deletingRef.current = false;
    }
  };

  const goToPage = (target: number) => {
    setFilters({ page: target ? String(target) : "" });
    window.scrollTo({ top: 0 });
  };

  // keep a title from the URL selectable even before the list arrives
  const workOptions =
    workTitle && !works.includes(workTitle) ? [workTitle, ...works] : works;

  return (
    <div style={styles.container}>
      <div style={styles.content}>
        <h1 style={styles.title}>
          {wordId ? t("linesWithWord") : t("originalSentences")}
        </h1>
        {wordId ? (
          <button
            type="button"
            onClick={() => setFilters({ wordId: "" })}
            style={{ ...styles.button, marginBottom: 16 }}
          >
            {t("clearWordFilter")}
          </button>
        ) : (
          <p style={styles.subtitle}>{t("originalSentencesSub")}</p>
        )}

        <div style={styles.filters}>
          <select
            aria-label={t("language")}
            value={language}
            // a title may not exist in the other language, so start over
            onChange={(e) =>
              setFilters({ language: e.target.value, workTitle: "" })
            }
            style={styles.input}
          >
            <option value="">{t("allLanguages")}</option>
            {STUDY_LANGUAGES.map(({ value, code }) => (
              <option key={value} value={value}>
                {meaningLanguageName(code, locale)}
              </option>
            ))}
          </select>
          <select
            aria-label={t("workTitle")}
            value={workTitle}
            onChange={(e) => setFilters({ workTitle: e.target.value })}
            style={styles.input}
          >
            <option value="">{t("allWorks")}</option>
            {workOptions.map((title) => (
              <option key={title} value={title}>
                {title}
              </option>
            ))}
          </select>
          <input
            type="search"
            aria-label={t("searchLines")}
            placeholder={t("searchLines")}
            value={searchText}
            onChange={(e) => handleSearch(e.target.value)}
            style={{ ...styles.input, flex: "2 1 220px" }}
          />
        </div>

        {failed && <p style={styles.error}>{t("fetchSentencesFailed")}</p>}
        {!failed && !result && <p style={styles.empty}>{t("loading")}</p>}
        {result && (
          <>
            <div style={styles.toolbar}>
              <span>{t("sentenceCount", { count: result.totalElements })}</span>
              {result.content.length > 0 && (
                <button
                  type="button"
                  onClick={() => showAll(!allShown)}
                  style={styles.button}
                >
                  {allShown ? t("hideAllTranslations") : t("showAllTranslations")}
                </button>
              )}
            </div>
            {result.content.length === 0 && (
              <p style={styles.empty}>{t("noLines")}</p>
            )}
            {result.content.map((sentence) => (
              <OriginalSentenceCard
                key={sentence.id}
                sentence={sentence}
                translationVisible={allShown !== flipped.has(sentence.id)}
                onToggleTranslation={() => toggleTranslation(sentence.id)}
                onDelete={() => handleDelete(sentence.id)}
              />
            ))}
            {result.totalPages > 1 && (
              <nav style={styles.pagination}>
                <button
                  type="button"
                  disabled={page === 0}
                  onClick={() => goToPage(page - 1)}
                  style={{ ...styles.button, opacity: page === 0 ? 0.5 : 1 }}
                >
                  {t("prev")}
                </button>
                <span>
                  {page + 1} / {result.totalPages}
                </span>
                <button
                  type="button"
                  disabled={page + 1 >= result.totalPages}
                  onClick={() => goToPage(page + 1)}
                  style={{
                    ...styles.button,
                    opacity: page + 1 >= result.totalPages ? 0.5 : 1,
                  }}
                >
                  {t("next")}
                </button>
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    minHeight: "100dvh",
    padding: "clamp(16px, 4vw, 28px) clamp(12px, 4vw, 26px)",
    background: "radial-gradient(circle at 20% 20%, #e0f2fe 0, #ffffff 35%)",
  },
  content: { maxWidth: 800, margin: "0 auto" },
  title: {
    fontSize: "clamp(24px, 6vw, 32px)",
    fontWeight: 800,
    color: "#0f172a",
    margin: "0 0 8px",
  },
  subtitle: { color: "#64748b", margin: "0 0 16px" },
  filters: { display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 16 },
  input: {
    flex: "1 1 150px",
    minWidth: 0,
    padding: "10px 12px",
    border: "1px solid #cbd5e1",
    borderRadius: 8,
    fontSize: 16,
    color: "#0f172a",
    background: "#fff",
  },
  toolbar: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 12,
    color: "#64748b",
  },
  button: {
    padding: "9px 14px",
    borderRadius: 8,
    border: "1px solid #d8dee9",
    background: "#f8fafc",
    color: "#0f172a",
    fontSize: 14,
    fontWeight: 600,
    cursor: "pointer",
  },
  error: { color: "#b91c1c" },
  empty: { textAlign: "center", color: "#64748b", padding: "40px 0" },
  pagination: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    marginTop: 20,
  },
};
