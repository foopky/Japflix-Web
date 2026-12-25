"use client";

import React, { FormEvent, useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { isAxiosError } from "axios";
import { api, useAccessToken } from "@/lib/api";
import { useI18n } from "@/lib/i18n-client";
import { useIsMobile, useResponsiveStyles } from "@/lib/responsive";
import { WORDS_PAGE_SIZE, fetchWordsPage } from "@/lib/words";
import {
  DEFAULT_MEANING_LANGUAGE,
  
  detectMeaningLanguage,
  matchesMeaningLanguage,
  meaningLanguageName,
  meaningLanguageOptions,
  meaningLanguageSuffix,

  meaningLanguagesIn,
} from "@/lib/languages";
import type {
  WordEntry,
  WordFolder,
  WordInput,
  WordbookClientProps,
} from "../../types/contents";
import OnboardingGuide, {
  markGuideAsSeen,
  shouldShowGuide,
} from "./component/OnboardingGuide";

// created automatically so a new user always has somewhere to put words
const DEFAULT_FOLDER_NAME = "(Default)";
const DEFAULT_FOLDER_LANGUAGE = "japanese";

const MENU_ITEMS = [
  "sharedFolders",
  "sentenceLists",
  "test",
  "settings",
  "howToUse",
] as const;
type MenuItem = (typeof MENU_ITEMS)[number];

const MENU_ROUTES: Record<Exclude<MenuItem, "howToUse">, string> = {
  sharedFolders: "/others/shared-folder",
  sentenceLists: "/others/view-sentences",
  test: "/others/quiz",
  settings: "/others/settings",
};

export default function WordbookPage({
  authToken,
  userId,
}: WordbookClientProps) {
  useAccessToken(authToken);
  const router = useRouter();
  const { t, locale } = useI18n();
  const isMobile = useIsMobile();
  const styles = useResponsiveStyles(baseStyles, mobileStyles);
  const [words, setWords] = useState<WordEntry[]>([]);
  const [addWord, setAddWord] = useState<WordInput | null>(null);
  const [checkedWordIds, setCheckedWordIds] = useState<number[]>([]);
  const [folders, setFolders] = useState<WordFolder[]>([]);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  
  // 1-based for the UI; the backend is 0-based. `words` holds only the page
  // currently on screen, so totals have to come from the server.
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [totalWordCount, setTotalWordCount] = useState(0);
  
  const [showGuide, setShowGuide] = useState(false);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  // "" = show every folder regardless of the language its meanings are in
  const [meaningLanguageFilter, setMeaningLanguageFilter] = useState("");

  // ref for header checkbox (to support indeterminate state)
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  // guards against creating "(Default)" twice (e.g. StrictMode double mount)
  const creatingDefaultFolderRef = useRef(false);
  // words whose learned flag is being saved, so a double click can't race itself
  const savingLearnedRef = useRef(new Set<number>());
  const allChecked = words.length > 0 && checkedWordIds.length === words.length;

  // keep header checkbox indeterminate when some items are selected
  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate =
        checkedWordIds.length > 0 && checkedWordIds.length < words.length;
    }
  }, [checkedWordIds, words]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        menuRef.current &&
        event.target instanceof Node &&
        !menuRef.current.contains(event.target)
      ) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const handleToggleSelectAll = (checked: boolean) => {
    if (checked) {
      setCheckedWordIds(words.map((w) => w.id));
    } else {
      setCheckedWordIds([]);
    }
  };

  // current directory/folder shown in the table
  const [currentFolderId, setCurrentFolderId] = useState<number | null>(null);
  // when adding a word, choose which folder to add it to
  const [addWordFolderId, setAddWordFolderId] = useState<number | null>(null);

  // show/hide Add Word modal
  const [showAddForm, setShowAddForm] = useState(false);

  // Create Directory modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);

  // Delete Directory modal: the user has to type the name to confirm
  const [deleteTarget, setDeleteTarget] = useState<{
    id: number;
    name: string;
    wordCount: number;
  } | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  // state only updates on the next render, too late to stop a fast double click
  const deletingRef = useRef(false);
  const [folderForm, setFolderForm] = useState<{
    name: string;
    language: string;
    meaningLanguage: string;
  }>({
    name: "",
    language: "japanese",
    meaningLanguage: DEFAULT_MEANING_LANGUAGE,
  });

  // fetch folders for initial load (extracted so it can be reused)
  const fetchFolders = async (): Promise<WordFolder[] | undefined> => {
    try {
      const response = await api.get(`/folder/getfolderUser/${userId}`);
      const folderList: WordFolder[] = response.data;
      setFolders(folderList);
      if (folderList && folderList.length > 0) {
        // set current folder to first when loaded
        setCurrentFolderId(folderList[0].id);
      } else {
        setCurrentFolderId(null);
      }
      return folderList;
    } catch (error) {
      console.error("Failed to fetch folders:", error);
      alert(t("fetchFoldersFailed"));
    }
  };

  // a user with no directory at all cannot add a word, so give them one
  const ensureDefaultFolder = async (
    folderList: WordFolder[] | undefined,
  ): Promise<WordFolder[] | undefined> => {
    if (!folderList || folderList.length > 0) return folderList;
    if (creatingDefaultFolderRef.current) return folderList;
    creatingDefaultFolderRef.current = true;
    try {
      await api.post(
        `/folder/wordfolder?user_id=${encodeURIComponent(userId)}`,
        {
          name: DEFAULT_FOLDER_NAME,
          language: DEFAULT_FOLDER_LANGUAGE,
          // nobody gets to pick for the auto-created folder, so guess from the
          // browser locale
          meaningLanguage: detectMeaningLanguage(locale),
        },
      );
      return await fetchFolders();
    } catch (error) {
      console.error("Failed to create the default folder:", error);
      return folderList;
    } finally {
      // released once the call settles, so deleting the last directory
      // can trigger the default folder again
      creatingDefaultFolderRef.current = false;
    }
  };

  const resetWordList = () => {
    setWords([]);
    setTotalPages(0);
    setTotalWordCount(0);
    setCurrentPage(1);
  };

  // fetch a single page of words for a folder. `page` is 1-based (UI numbering)
  const fetchWords = async (folderId: number | null, page = 1) => {
    if (!folderId) {
      resetWordList();
      return;
    }
    try {
      const result = await fetchWordsPage(folderId, page - 1);
      setWords(result.content);
      setTotalPages(result.totalPages);
      setTotalWordCount(result.totalElements);
      // trust the server's page number in case it clamped ours
      setCurrentPage(result.page + 1);
    } catch (error) {
      console.error("Failed to fetch words:", error);
      alert(t("fetchWordsFailed"));
    }
  };

  useEffect(() => {
    const bootstrap = async () => {
      try {
        // a brand new account has no directory yet -> create "(Default)"
        const folderList = await ensureDefaultFolder(await fetchFolders());
        if (folderList && folderList.length > 0) {
          // fetch words for the first folder (or currentFolderId if already set)
          const initialFolderId = currentFolderId ?? folderList[0].id;
          setCurrentFolderId(initialFolderId);
          await fetchWords(initialFolderId);
        }
      } finally {
        setIsInitialLoading(false);
      }
    };
    bootstrap();
  }, [authToken, userId]);

  // show the usage guide the first time someone lands on the wordbook
  useEffect(() => {
    if (shouldShowGuide()) setShowGuide(true);
  }, []);

  const handleCloseGuide = () => {
    markGuideAsSeen();
    setShowGuide(false);
  };

  

  const handleAddWord = (e?: FormEvent) => {
    // when Add button clicked: open modal and initialize form model
    if (e) e.preventDefault();
    const initial: WordInput = {
      language: "japanese",
      pos: "",
      word: "",
      meaning: "",
      learned: false,
      kundoku: "",
      ondoku: "",
      pronunciation: "",
      example: "",
    };
    setAddWord(initial);
    // default target folder for new word -> currently selected folder
    setAddWordFolderId(currentFolderId ?? folders[0]?.id ?? null);
    setShowAddForm(true);
  };

  const handleCloseForm = () => {
    setShowAddForm(false);
    setAddWord(null);
  };

  const handleFormChange = (
    field: keyof WordInput,
    value: string | boolean | number,
  ) => {
    if (!addWord) return;
    setAddWord({ ...addWord, [field]: value } as WordInput);
  };

  const handleSubmitForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!addWord) return;
    try {
      const response = await api.post(`/words`, addWord);
      const created: WordEntry = response?.data || {
        id: Date.now(),
        ...addWord,
      };
      // if user selected a folder to attach this word to, call addwordtofolder
      if (addWordFolderId) {
        try {
          const lang = (created.language || addWord.language || "english")
            .toString()
            .toLowerCase();
          await api.post(
            `/folder/addwordtofolder/${encodeURIComponent(lang)}/${
              created.id
            }/${addWordFolderId}`,
            {},
          );
        } catch (err) {
          console.error("addwordtofolder failed:", err);
          alert(t("addToFolderFailed"));
        }
      }
      // setWords((prev) => [created, ...prev]);
      setShowAddForm(false);
      setAddWord(null);
      // refresh the page we're on so the totals stay right
      await fetchWords(currentFolderId, currentPage);
      alert(t("wordAdded"));
    } catch (error) {
      console.error("Word add error: ", error);
      alert(t("wordAddFailed"));
    }
  };

  // folders whose meanings are written in the selected language
  const visibleFolders = folders.filter((f) =>
    matchesMeaningLanguage(f.meaningLanguage, meaningLanguageFilter),
  );
  // only offer languages that some folder actually uses
  const folderMeaningLanguages = meaningLanguagesIn(folders, locale);

  // when user selects a folder to view, update currentFolderId and reload words
  const handleSelectFolderForView = async (folderId: number | null) => {
    setCurrentFolderId(folderId);
    setCheckedWordIds([]);
    if (folderId === null) {
      resetWordList();
      return;
    }
    await fetchWords(folderId, 1);
  };

  // filtering away the folder currently on screen would leave the table showing
  // words the filter says to hide, so jump to the first one that survives
  const handleMeaningLanguageFilter = async (code: string) => {
    setMeaningLanguageFilter(code);
    const remaining = folders.filter((f) =>
      matchesMeaningLanguage(f.meaningLanguage, code),
    );
    if (currentFolderId && remaining.some((f) => f.id === currentFolderId)) {
      return;
    }
    await handleSelectFolderForView(remaining[0]?.id ?? null);
  };

  // --- Create Directory handlers ---
  const handleCreateDirectory = () => {
    setFolderForm({
      name: "",
      language: "japanese",
      // preselect the language the user most likely writes meanings in
      meaningLanguage: detectMeaningLanguage(locale),
    });
    setShowCreateModal(true);
  };

  const handleCreateFormChange = (
    field: "name" | "language" | "meaningLanguage",
    value: string,
  ) => {
    setFolderForm((prev) => ({ ...prev, [field]: value }));
  };

  const submitCreateDirectory = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!folderForm.name.trim()) {
      alert(t("enterFolderName"));
      return;
    }
    try {
      setCreating(true);
      // POST to backend (matches the curl you provided)
      const url = `/folder/wordfolder?user_id=${encodeURIComponent(userId)}`;
      await api.post(url, {
        name: folderForm.name,
        language: folderForm.language,
        meaningLanguage: folderForm.meaningLanguage,
      });
      // refresh folder list after creation
      await fetchFolders();
      setShowCreateModal(false);
      alert(t("directoryCreated"));
    } catch (error) {
      console.error("Create directory error:", error);
      alert(t("directoryCreateFailed"));
    } finally {
      setCreating(false);
    }
  };
  const handleDeleteWord = async () => {
    if (checkedWordIds.length === 0) {
      alert(t("selectWordToDelete"));
      return;
    }
    if (
      !window.confirm(
        t("confirmDeleteWords", { count: checkedWordIds.length }),
      )
    ) {
      return;
    }
    try {
      // wait for every delete so we don't clear the list on a failed request
      await Promise.all(
        checkedWordIds.map((id) =>
          api.delete(`/words`, {
            data: {
              wordId: id,
              folderId: currentFolderId,
            },
          }),
        ),
      );
      const deletedCount = checkedWordIds.length;
      setCheckedWordIds([]);
      // deleting the last rows of the last page removes the page itself, so
      // step back rather than landing on an empty one
      const remaining = Math.max(0, totalWordCount - deletedCount);
      const lastPage = Math.max(1, Math.ceil(remaining / WORDS_PAGE_SIZE));
      await fetchWords(currentFolderId, Math.min(currentPage, lastPage));
      alert(t("wordsDeleted"));
    } catch (error) {
      console.error("Failed to delete words:", error);
      alert(t("wordsDeleteFailed"));
      // resync so partially-deleted state is reflected correctly
      await fetchWords(currentFolderId, currentPage);
    }
  };

  const handleCheckboxChange = (id: number, checked: boolean) => {
    setCheckedWordIds((prevIds) => {
      if (checked) {
        return [...prevIds, id];
      } else {
        return prevIds.filter((wordId) => wordId !== id);
      }
    });
  };

  const handleDeleteDirectory = () => {
    if (!currentFolderId) {
      alert(t("noDirectoryToDelete"));
      return;
    }
    const folder = folders.find((f) => f.id === currentFolderId);
    setDeleteConfirmText("");
    setDeleteTarget({
      id: currentFolderId,
      name: folder?.name.trim() || `folder ${currentFolderId}`,
      // the folder-wide count: `words` is only the page on screen
      wordCount: totalWordCount,
    });
  };

  // NFC so a Korean or Japanese name matches however the keyboard composes it
  const deleteNameMatches =
    deleteTarget !== null &&
    deleteConfirmText.trim().normalize("NFC") ===
      deleteTarget.name.normalize("NFC");

  const closeDeleteModal = () => {
    if (!deleting) setDeleteTarget(null);
  };

  const submitDeleteDirectory = async (e: FormEvent) => {
    e.preventDefault();
    if (!deleteTarget || !deleteNameMatches || deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      await api.delete(`/folder/${deleteTarget.id}`);
      setDeleteTarget(null);
      // the selected rows went away with the directory
      setCheckedWordIds([]);
      // if that was the last directory, put "(Default)" back so the
      // wordbook never ends up in an unusable state
      const updated = await ensureDefaultFolder(await fetchFolders());
      if (updated && updated.length > 0) {
        const newId = updated[0].id;
        setCurrentFolderId(newId);
        await fetchWords(newId, 1);
      } else {
        setCurrentFolderId(null);
        resetWordList();
      }
      alert(t("directoryDeleted"));
    } catch (err) {
      console.error("Delete directory failed:", err);
      alert(t("directoryDeleteFailed"));
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const handleQuickMenuSelect = (item: MenuItem) => {
    // NOTE: folders are intentionally NOT passed in the URL. WordFolder embeds
    // the User object (incl. password), and each destination fetches its own
    // folders, so putting them in the query string would leak that data into
    // the address bar, browser history and server logs.
    if (item === "howToUse") {
      setShowGuide(true);
    } else {
      router.push(MENU_ROUTES[item]);
    }

    setIsMenuOpen(false);
  };

  const handleCreateSentence = (entry: WordEntry) => {
    const query = new URLSearchParams({
      word: entry.word,
      wordId: entry.id.toString(),
    });
    router.push(`/others/create-sentences?${query.toString()}`);
  };

  const handleViewSentence = (entry: WordEntry) => {
    const query = new URLSearchParams({
      wordId: entry.id.toString(),
    });
    router.push(`/others/view-sentences?${query.toString()}`);
  };

  const handleLearnedClick = async (word: WordEntry) => {
    if (savingLearnedRef.current.has(word.id)) return;
    savingLearnedRef.current.add(word.id);

    const setLearned = (learned: boolean) =>
      setWords((prev) =>
        prev.map((w) => (w.id === word.id ? { ...w, learned } : w)),
      );
    // optimistic: flip the box now, put it back if the save is rejected
    const learned = !word.learned;
    setLearned(learned);
    try {
      await api.patch(`/words/${word.id}/learned`, { learned });
    } catch (error) {
      console.error("Failed to save learned state:", error);
      setLearned(word.learned);
      alert(
        isAxiosError(error) && error.response?.status === 403
          ? t("learnedForbidden")
          : t("learnedFailed"),
      );
    } finally {
      savingLearnedRef.current.delete(word.id);
    }
  };

  // Kundoku/Ondoku only make sense for Japanese, so hide them otherwise
  const currentFolder = folders.find((f) => f.id === currentFolderId);
  const showJapaneseColumns = (currentFolder?.language ?? "")
    .toLowerCase()
    .includes("japan");

  // Pagination is server-side: `words` is already exactly one page, and
  // totalPages/totalWordCount come from the response envelope.
  const pageCount = Math.max(1, totalPages);

  // sliding window of page numbers, kept centered on the current page. Ten
  // buttons is wider than a phone screen, so narrow viewports get half of them.
  const PAGE_WINDOW = isMobile ? 5 : 10;
  const pageStart =
    pageCount <= PAGE_WINDOW
      ? 1
      : Math.min(
          Math.max(1, currentPage - Math.floor(PAGE_WINDOW / 2)),
          pageCount - PAGE_WINDOW + 1,
        );
  const pageNumbers = Array.from(
    { length: Math.min(PAGE_WINDOW, pageCount) },
    (_, i) => pageStart + i,
  );

  const handlePageChange = async (page: number) => {
    const target = Math.min(Math.max(1, page), pageCount);
    if (target === currentPage) return;
    // selection is per page — carrying it over would let a user delete rows
    // they can no longer see
    setCheckedWordIds([]);
    await fetchWords(currentFolderId, target);
  };

  return (
    <div style={styles.container}>
      <OnboardingGuide open={showGuide} onClose={handleCloseGuide} />
      <div style={styles.menuWrapper} ref={menuRef}>
        <button
          type="button"
          aria-label={t("menuToggle")}
          aria-expanded={isMenuOpen}
          onClick={() => setIsMenuOpen((prev) => !prev)}
          style={{
            ...styles.menuButton,
            ...(isMenuOpen ? styles.menuButtonActive : {}),
          }}
        >
          <span style={styles.menuIconLine} />
          <span style={styles.menuIconLine} />
          <span style={styles.menuIconLine} />
        </button>
        {isMenuOpen && (
          <div style={styles.menuDropdown}>
            {MENU_ITEMS.map((item) => (
              <button
                type="button"
                key={item}
                style={styles.menuItem}
                onClick={() => handleQuickMenuSelect(item)}
              >
                {t(item)}
              </button>
            ))}
          </div>
        )}
      </div>
      {/* Top Area (Header and Buttons) */}
      <header style={styles.header}>
        <h1 style={styles.title}>Japflix Voca</h1>
        <div style={styles.buttonGroup}>
          <button
            onClick={handleAddWord}
            style={{ ...styles.button, ...styles.addButton }}
          >
            ➕ {t("addWord")}
          </button>
          <button onClick={handleCreateDirectory} style={styles.button}>
            📁 {t("createDirectory")}
          </button>
          <button
            onClick={handleDeleteDirectory}
            style={{ ...styles.button, ...styles.deleteButton }}
            disabled={!currentFolderId}
            title={
              currentFolderId
                ? t("deleteCurrentDirectory")
                : t("noDirectoryToDelete")
            }
          >
            🗑️ {t("deleteDirectory")}
          </button>
          <button
            onClick={handleDeleteWord}
            style={{ ...styles.button, ...styles.deleteButton }}
            disabled={checkedWordIds.length === 0}
          >
            🗑️ {t("deleteWords", { count: checkedWordIds.length })}
          </button>
        </div>
      </header>

      {/* Create Directory Modal */}
      {showCreateModal && (
        <div
          style={styles.modalOverlay}
          onMouseDown={() => setShowCreateModal(false)}
        >
          <div
            style={styles.modal}
            onMouseDown={(e) => {
              e.stopPropagation();
            }}
          >
            <div style={styles.modalHeader}>
              <h3>{t("createDirectoryTitle")}</h3>
            </div>
            <form onSubmit={submitCreateDirectory}>
              <div style={{ ...styles.modalBody, gridTemplateColumns: "1fr" }}>
                <label style={styles.label}>
                  {t("name")}
                  <input
                    style={styles.input}
                    value={folderForm.name}
                    onChange={(e) =>
                      handleCreateFormChange("name", e.target.value)
                    }
                    required
                    placeholder="my-japanese-list"
                  />
                </label>
                <label style={styles.label}>
                  {t("language")}
                  <input
                    style={styles.input}
                    value={folderForm.language}
                    onChange={(e) =>
                      handleCreateFormChange("language", e.target.value)
                    }
                    placeholder="japanese"
                    required
                  />
                </label>
                <label style={styles.label}>
                  {t("meaningLanguage")}
                  <select
                    style={styles.input}
                    value={folderForm.meaningLanguage}
                    onChange={(e) =>
                      handleCreateFormChange("meaningLanguage", e.target.value)
                    }
                    required
                  >
                    {meaningLanguageOptions(locale).map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.name}
                      </option>
                    ))}
                  </select>
                  <span style={styles.fieldHint}>{t("meaningLanguageHint")}</span>
                </label>
              </div>
              <div style={styles.modalFooter}>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  style={styles.button}
                  disabled={creating}
                >{t("cancel")}</button>
                <button
                  type="submit"
                  style={{ ...styles.button, ...styles.addButton }}
                  disabled={creating}
                >
                  {creating ? t("creating") : t("create")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Directory Modal */}
      {deleteTarget && (
        <div style={styles.modalOverlay} onMouseDown={closeDeleteModal}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-directory-title"
            style={styles.modal}
            onMouseDown={(e) => {
              e.stopPropagation();
            }}
          >
            <div style={styles.modalHeader}>
              <h3 id="delete-directory-title">{t("deleteDirectory")}</h3>
            </div>
            <form onSubmit={submitDeleteDirectory}>
              <div style={{ ...styles.modalBody, gridTemplateColumns: "1fr" }}>
                <div style={styles.deleteWarning}>
                  <strong>{t("cannotUndo")}</strong>
                  <div>
                    {t("deleteDirectoryWarning", {
                      count: deleteTarget.wordCount,
                    })}
                  </div>
                </div>
                <label style={styles.label}>
                  <span>{t("typeNameToConfirm")}</span>
                  <strong style={styles.deleteName}>{deleteTarget.name}</strong>
                  <input
                    style={styles.input}
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    disabled={deleting}
                    autoFocus
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
              </div>
              <div style={styles.modalFooter}>
                <button
                  type="button"
                  onClick={closeDeleteModal}
                  style={styles.button}
                  disabled={deleting}
                >{t("cancel")}</button>
                <button
                  type="submit"
                  style={{
                    ...styles.button,
                    ...styles.deleteButton,
                    ...(!deleteNameMatches || deleting
                      ? { opacity: 0.5, cursor: "not-allowed" }
                      : {}),
                  }}
                  disabled={!deleteNameMatches || deleting}
                >
                  {deleting ? t("deleting") : t("delete")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Word Modal */}
      {showAddForm && addWord && (
        <div style={styles.modalOverlay} onMouseDown={handleCloseForm}>
          <div
            style={styles.modal}
            onMouseDown={(e) => {
              // prevent overlay click from closing when interacting inside modal
              e.stopPropagation();
            }}
          >
            <div style={styles.modalHeader}>
              <h3>{t("addWordTitle")}</h3>
            </div>
            <form onSubmit={handleSubmitForm}>
              <div style={styles.modalBody}>
                <label style={styles.label}>
                  {t("folder")}
                  <select
                    style={styles.input}
                    value={addWordFolderId ?? ""}
                    onChange={(e) => {
                      const v = e.target.value;
                      setAddWordFolderId(v === "" ? null : parseInt(v, 10));
                    }}
                  >
                    <option value="">{t("chooseDirectory")}</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.language}
                        {meaningLanguageSuffix(f.meaningLanguage, locale, " → ")})
                      </option>
                    ))}
                  </select>
                </label>
                <label style={styles.label}>
                  {t("language")}
                  <input
                    style={styles.input}
                    value={addWord.language}
                    onChange={(e) =>
                      handleFormChange("language", e.target.value)
                    }
                  />
                </label>
                <label style={styles.label}>
                  {t("pos")}
                  <input
                    style={styles.input}
                    value={addWord.pos}
                    onChange={(e) => handleFormChange("pos", e.target.value)}
                  />
                </label>
                <label style={styles.label}>
                  {t("word")}
                  <input
                    style={styles.input}
                    value={addWord.word}
                    onChange={(e) => handleFormChange("word", e.target.value)}
                    required
                  />
                </label>
                <label style={styles.label}>
                  {t("meaning")}
                  <textarea
                    style={styles.textarea}
                    value={addWord.meaning}
                    onChange={(e) =>
                      handleFormChange("meaning", e.target.value)
                    }
                  />
                </label>
                <label style={styles.inlineLabel}>
                  <input
                    type="checkbox"
                    checked={addWord.learned}
                    onChange={(e) =>
                      handleFormChange("learned", e.target.checked)
                    }
                  />{" "}
                  {t("learned")}
                </label>
                <label style={styles.label}>
                  {t("kundoku")}
                  <input
                    style={styles.input}
                    value={addWord.kundoku}
                    onChange={(e) =>
                      handleFormChange("kundoku", e.target.value)
                    }
                  />
                </label>
                <label style={styles.label}>
                  {t("ondoku")}
                  <input
                    style={styles.input}
                    value={addWord.ondoku}
                    onChange={(e) => handleFormChange("ondoku", e.target.value)}
                  />
                </label>
                <label style={styles.label}>
                  {t("pronunciation")}
                  <input
                    style={styles.input}
                    value={addWord.pronunciation}
                    onChange={(e) =>
                      handleFormChange("pronunciation", e.target.value)
                    }
                  />
                </label>
              </div>
              <div style={styles.modalFooter}>
                <button
                  type="button"
                  onClick={handleCloseForm}
                  style={styles.button}
                >{t("cancel")}</button>
                <button
                  type="submit"
                  style={{ ...styles.button, ...styles.addButton }}
                >{t("save")}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* folder chooser / quick switch (optional) */}
      {folders.length > 0 && (
        <div style={styles.folderControls}>
          <div>
            <label style={{ marginInlineEnd: 8 }}>{t("showFolder")}</label>
            <select
              value={currentFolderId ?? ""}
              onChange={(e) =>
                handleSelectFolderForView(
                  e.target.value === "" ? null : parseInt(e.target.value, 10),
                )
              }
            >
              <option value="">{t("none")}</option>
              {visibleFolders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                  {meaningLanguageSuffix(f.meaningLanguage, locale)}
                </option>
              ))}
            </select>
          </div>
          {folderMeaningLanguages.length > 0 && (
            <div>
              <label style={{ marginInlineEnd: 8 }}>{t("meaningLanguage")}:</label>
              <select
                value={meaningLanguageFilter}
                onChange={(e) => handleMeaningLanguageFilter(e.target.value)}
              >
                <option value="">{t("allLanguages")}</option>
                {folderMeaningLanguages.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* 📖 Word Display Area (Table and Scroll) */}
      <section style={styles.wordTableContainer}>
        {/* 🌟 Current Directory Display Area */}
        <div style={styles.directoryDisplay}>
          <span style={styles.directoryText}>
            {t("currentDirectory")}{" "}
            <strong>{currentFolder?.name ?? t("noFolderSelected")}</strong>
            {currentFolder?.meaningLanguage &&
              ` · ${t("meaningIn", {
                language: meaningLanguageName(
                  currentFolder.meaningLanguage,
                  locale,
                ),
              })}`}
          </span>
        </div>

        {/* Scrollable Table Container */}
        <div style={styles.scrollWrapper}>
          <table style={styles.table}>
            <thead>
              <tr style={styles.headerRow}>
                <th style={{ ...styles.tableHeader, width: "3%" }}>
                  <input
                    type="checkbox"
                    ref={selectAllRef}
                    checked={allChecked}
                    onChange={(e) => handleToggleSelectAll(e.target.checked)}
                  />
                </th>
                <th style={{ ...styles.tableHeader, width: "10%" }}>
                  {t("language")}
                </th>
                <th style={{ ...styles.tableHeader, width: "5%" }}>{t("pos")}</th>
                <th style={{ ...styles.tableHeader, width: "15%" }}>{t("word")}</th>
                <th style={{ ...styles.tableHeader, width: "25%" }}>{t("meaning")}</th>
                <th style={{ ...styles.tableHeader, width: "5%" }}>{t("learned")}</th>
                {showJapaneseColumns && (
                  <>
                    <th style={{ ...styles.tableHeader, width: "10%" }}>
                      {t("kundoku")}
                    </th>
                    <th style={{ ...styles.tableHeader, width: "10%" }}>
                      {t("ondoku")}
                    </th>
                  </>
                )}
                <th style={{ ...styles.tableHeader, width: "17%" }}>
                  {t("pronunciation")}
                </th>
                <th
                  style={{
                    ...styles.tableHeader,
                    width: "10%",
                    textAlign: "center",
                  }}
                >
                  {t("addSentence")}
                </th>
                <th
                  style={{
                    ...styles.tableHeader,
                    width: "10%",
                    textAlign: "center",
                  }}
                >
                  {t("viewSentence")}
                </th>
              </tr>
            </thead>
            <tbody>
              {words.map((word) => (
                <tr key={word.id} style={styles.dataRow}>
                  <td style={styles.checkboxCell}>
                    <input
                      type="checkbox"
                      checked={checkedWordIds.includes(word.id)}
                      onChange={(e) =>
                        handleCheckboxChange(word.id, e.target.checked)
                      }
                    />
                  </td>
                  <td style={styles.tableCell}>{word.language}</td>
                  <td style={styles.tableCell}>{word.pos}</td>
                  <td style={styles.tableCell}>{word.word}</td>
                  <td style={styles.tableCell}>{word.meaning}</td>
                  <td style={styles.tableCell}>
                    <input
                      type="checkbox"
                      checked={word.learned}
                      onChange={() => handleLearnedClick(word)}
                    />
                  </td>
                  {showJapaneseColumns && (
                    <>
                      <td style={styles.tableCell}>{word.kundoku}</td>
                      <td style={styles.tableCell}>{word.ondoku}</td>
                    </>
                  )}
                  <td style={styles.tableCell}>{word.pronunciation}</td>
                  <td style={{ ...styles.tableCell, textAlign: "center" }}>
                    <button
                      type="button"
                      onClick={() => handleCreateSentence(word)}
                      style={styles.createSentenceButton}
                      title={t("addSentenceTitle")}
                    >
                      +
                    </button>
                  </td>
                  <td style={{ ...styles.tableCell, textAlign: "center" }}>
                    <button
                      type="button"
                      onClick={() => handleViewSentence(word)}
                      style={styles.viewSentenceButton}
                      title={t("viewSentenceTitle")}
                    >
                      📄
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {isInitialLoading ? (
          <div style={styles.noData}>{t("loading")}</div>
        ) : (
          words.length === 0 && (
            <div style={styles.noData}>{t("emptyDirectory")}</div>
          )
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div style={styles.pagination}>
            <button
              onClick={() => handlePageChange(currentPage - 1)}
              disabled={currentPage === 1}
              style={{
                ...styles.pageButton,
                ...(currentPage === 1 ? styles.pageButtonDisabled : {}),
              }}
            >
              {t("prev")}
            </button>
            {pageNumbers.map((page) => (
              <button
                key={page}
                onClick={() => handlePageChange(page)}
                style={{
                  ...styles.pageButton,
                  ...(currentPage === page ? styles.pageButtonActive : {}),
                }}
              >
                {page}
              </button>
            ))}
            <button
              onClick={() => handlePageChange(currentPage + 1)}
              disabled={currentPage === pageCount}
              style={{
                ...styles.pageButton,
                ...(currentPage === pageCount ? styles.pageButtonDisabled : {}),
              }}
            >
              {t("next")}
            </button>
            <span style={styles.pageEllipsis}>
              {t("pageInfo", {
                page: currentPage,
                pages: pageCount,
                count: totalWordCount,
              })}
            </span>
          </div>
        )}
      </section>
    </div>
  );
}

const baseStyles: Record<string, React.CSSProperties> = {
  container: {
    padding: "20px",
    maxWidth: "1200px",
    margin: "0 auto",
    fontFamily: "Nanum Gothic, Arial, sans-serif",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "16px",
    marginBottom: "30px",
    borderBottom: "2px solid #eee",
    paddingBottom: "10px",
    // reserve space so the fixed hamburger button never covers the buttons
    paddingInlineEnd: "64px",
  },
  title: {
    fontSize: "28px",
    color: "#333",
  },
  buttonGroup: {
    display: "flex",
    gap: "10px",
    flexWrap: "wrap",
  },
  menuWrapper: {
    position: "fixed",
    top: 20,
    insetInlineEnd: 20,
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-end",
    gap: 12,
    zIndex: 1101,
  },
  menuButton: {
    width: 54,
    height: 54,
    borderRadius: "50%",
    border: "none",
    backgroundImage: "linear-gradient(135deg, #0f172a, #1e293b)",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    cursor: "pointer",
    boxShadow: "0 10px 25px rgba(15, 23, 42, 0.35)",
    transition: "transform 0.2s ease, box-shadow 0.2s ease",
  },
  menuButtonActive: {
    transform: "scale(1.05)",
    boxShadow: "0 12px 30px rgba(15, 23, 42, 0.45)",
  },
  menuIconLine: {
    width: 20,
    height: 2,
    borderRadius: 2,
    backgroundColor: "#fff",
  },
  menuDropdown: {
    width: 220,
    display: "flex",
    flexDirection: "column",
    gap: 10,
    padding: 12,
    borderRadius: 18,
    backgroundColor: "rgba(255, 255, 255, 0.92)",
    boxShadow: "0 18px 45px rgba(15, 23, 42, 0.25)",
    border: "1px solid #e2e8f0",
    backdropFilter: "blur(6px)",
  },
  menuItem: {
    width: "100%",
    border: "1px solid #d8dee9",
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: "12px 16px",
    textAlign: "start",
    fontSize: 15,
    fontWeight: 600,
    color: "#0f172a",
    letterSpacing: 0.2,
    cursor: "pointer",
    transition: "transform 0.2s ease, box-shadow 0.2s ease",
    boxShadow: "0 8px 18px rgba(15, 23, 42, 0.08)",
  },
  button: {
    padding: "10px 15px",
    borderRadius: "6px",
    border: "1px solid #ccc",
    backgroundColor: "#fff",
    cursor: "pointer",
    fontSize: "14px",
    fontWeight: "bold",
    transition: "background-color 0.2s",
  },
  addButton: {
    backgroundColor: "#03a9fc",
    color: "white",
    border: "none",
  },
  deleteButton: {
    backgroundColor: "#dc3545",
    color: "white",
    border: "none",
  },
  sectionTitle: {
    fontSize: "22px",
    color: "#555",
    marginBottom: "15px",
    borderInlineStart: "4px solid #0070f3",
    paddingInlineStart: "10px",
  },
  folderControls: {
    margin: "10px 0",
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "18px",
    textAlign: "start",
  },
  wordTableContainer: {
    marginBottom: "40px",
    position: "relative",
  },
  directoryDisplay: {
    textAlign: "end",
    marginBottom: "10px",
  },
  directoryText: {
    fontSize: "16px",
    color: "#0070f3",
    padding: "5px 10px",
    borderRadius: "4px",
    backgroundColor: "#e6f7ff",
  },
  scrollWrapper: {
    // let the wide table scroll inside its own box instead of the whole page
    overflowX: "auto",
    WebkitOverflowScrolling: "touch",
    border: "1px solid #ddd",
    borderRadius: "8px",
    width: "100%",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    minWidth: "1200px", // 가로 스크롤을 위해 최소 너비 확보
  },
  headerRow: {
    backgroundColor: "#f4f4f4",
    position: "sticky",
    top: 0,
    zIndex: 1,
  },
  tableHeader: {
    padding: "12px 10px",
    textAlign: "start",
    borderBottom: "2px solid #ddd",
    fontSize: "14px",
    color: "#333",
  },
  dataRow: {
    borderBottom: "1px solid #eee",
  },
  tableCell: {
    padding: "10px",
    fontSize: "14px",
    whiteSpace: "nowrap",
  },
  createSentenceButton: {
    padding: "6px 10px",
    borderRadius: 6,
    border: "1px solid #03a9fc",
    backgroundColor: "#e6f7ff",
    color: "#026aa7",
    fontWeight: 700,
    cursor: "pointer",
  },
  viewSentenceButton: {
    padding: "6px 10px",
    borderRadius: 6,
    border: "1px solid #10b981",
    backgroundColor: "#d1fae5",
    color: "#065f46",
    fontWeight: 700,
    cursor: "pointer",
  },
  checkboxCell: {
    padding: "10px",
    textAlign: "center",
    width: "3%",
  },
  noData: {
    textAlign: "center",
    padding: "50px",
    color: "#999",
    fontSize: "18px",
    border: "1px solid #eee",
    borderTop: "none",
  },

  // --- Pagination styles ---
  pagination: {
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    // a full page window is wider than a narrow screen; wrapping it keeps the
    // row inside the page instead of stretching the document sideways
    flexWrap: "wrap",
    gap: "8px",
    marginTop: "20px",
    padding: "15px 0",
  },
  pageButton: {
    padding: "8px 14px",
    borderRadius: "6px",
    border: "1px solid #ccc",
    backgroundColor: "#fff",
    cursor: "pointer",
    fontSize: "14px",
    fontWeight: "600",
    transition: "all 0.2s ease",
    minWidth: "40px",
  },
  pageButtonActive: {
    backgroundColor: "#03a9fc",
    color: "#fff",
    border: "1px solid #03a9fc",
  },
  pageButtonDisabled: {
    opacity: 0.45,
    cursor: "not-allowed",
    backgroundColor: "#f8fafc",
  },
  pageEllipsis: {
    marginInlineStart: "8px",
    color: "#666",
    fontSize: "14px",
  },

  // --- Modal Styles ---
  modalOverlay: {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.45)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
  },
  modal: {
    backgroundColor: "#fff",
    borderRadius: 8,
    width: 680,
    maxWidth: "95%",
    boxShadow: "0 8px 24px rgba(0,0,0,0.2)",
    padding: 0,
  },
  modalHeader: {
    padding: "12px 16px",
    borderBottom: "1px solid #eee",
  },
  modalBody: {
    padding: "12px 16px",
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 10,
    maxHeight: 420,
    overflowY: "auto",
  },
  deleteWarning: {
    padding: "12px 14px",
    borderRadius: 8,
    border: "1px solid #f5c2c7",
    backgroundColor: "#f8d7da",
    color: "#842029",
    fontSize: 14,
    lineHeight: 1.5,
  },
  deleteName: {
    color: "#111827",
    overflowWrap: "anywhere",
    whiteSpace: "pre-wrap",
    userSelect: "text",
  },
  modalFooter: {
    padding: "12px 16px",
    display: "flex",
    justifyContent: "flex-end",
    gap: 10,
    borderTop: "1px solid #eee",
  },
  label: {
    display: "flex",
    flexDirection: "column",
    fontSize: 13,
    color: "#333",
  },
  inlineLabel: {
    gridColumn: "1 / -1",
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 14,
    paddingTop: 6,
  },
  fieldHint: {
    marginTop: 4,
    fontSize: 12,
    color: "#64748b",
  },
  input: {
    padding: "8px 10px",
    borderRadius: 6,
    border: "1px solid #ccc",
    marginTop: 6,
  },
  textarea: {
    padding: "8px 10px",
    borderRadius: 6,
    border: "1px solid #ccc",
    marginTop: 6,
    minHeight: 60,
    resize: "vertical",
  },
};

// Merged over baseStyles while the viewport is narrow. Only the keys that
// actually have to change are listed; everything else is inherited as-is.
const mobileStyles: Record<string, React.CSSProperties> = {
  container: { padding: "16px 12px 28px" },
  // the buttons wrap onto their own full-width row here, so only the title
  // has to keep clear of the floating menu button
  header: { paddingInlineEnd: 0, gap: 12, marginBottom: 20 },
  title: { fontSize: 22, margin: 0, paddingInlineEnd: 52 },
  buttonGroup: { width: "100%", gap: 8 },
  // two per row on a phone, and they share the leftover space evenly
  button: { flex: "1 1 140px", padding: "10px 12px", fontSize: 13 },
  menuWrapper: { top: 12, right: 12, gap: 8 },
  menuButton: { width: 46, height: 46 },
  menuDropdown: {
    // never let the panel reach past either edge of the screen
    width: "min(220px, calc(100vw - 24px))",
    padding: 10,
    gap: 8,
  },
  menuItem: { padding: "11px 14px", fontSize: 14 },
  folderControls: { flexDirection: "column", alignItems: "stretch", gap: 10 },
  directoryDisplay: { textAlign: "start" },
  directoryText: { display: "inline-block", fontSize: 14 },
  pagination: { gap: 6, marginTop: 16, padding: "12px 0" },
  pageButton: { padding: "8px 10px", minWidth: 36, fontSize: 13 },
  // the counter gets a line of its own under the buttons
  pageEllipsis: {
    flexBasis: "100%",
    marginInlineStart: 0,
    marginTop: 6,
    textAlign: "center",
  },
  // a tall form has to be scrollable from the top, not centred and cut off
  modalOverlay: {
    alignItems: "flex-start",
    padding: "16px 12px",
    overflowY: "auto",
  },
  modal: { width: "100%", maxWidth: "100%" },
  modalBody: { gridTemplateColumns: "1fr", maxHeight: "none" },
  modalFooter: { flexWrap: "wrap" },
  noData: { padding: "36px 16px", fontSize: 15 },
};
