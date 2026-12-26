"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n-client";
import { fetchOwnFolders } from "@/lib/review-sync";
import type { ReviewFolder } from "../../../types/contents";
import { styles } from "./styles";

/** Lists the user's own folders. Studying needs exactly one of them. */
export default function FolderPicker({
  userId,
  currentId,
  disabled,
  onPick,
}: {
  userId: string;
  currentId: number | null;
  disabled: boolean;
  onPick: (folderId: number) => void;
}) {
  const { t } = useI18n();
  const [folders, setFolders] = useState<ReviewFolder[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let ignore = false;
    fetchOwnFolders(userId)
      .then((list) => !ignore && setFolders(list))
      .catch((error) => {
        console.error("Failed to fetch folders:", error);
        if (!ignore) setFailed(true);
      });
    return () => {
      ignore = true;
    };
  }, [userId]);

  if (failed) return <p style={styles.error}>{t("fetchFoldersFailed")}</p>;
  if (!folders) return <p>{t("loading")}</p>;
  if (folders.length === 0) {
    return (
      <>
        <p>{t("noFoldersYet")}</p>
        <Link href="/" style={styles.button}>
          {t("goToWordbook")}
        </Link>
      </>
    );
  }
  return (
    <div style={styles.folderList}>
      {folders.map((folder) => {
        const isCurrent = folder.id === currentId;
        return (
          <button
            key={folder.id}
            type="button"
            aria-pressed={isCurrent}
            disabled={disabled || isCurrent}
            onClick={() => onPick(folder.id)}
            style={{
              ...styles.folderButton,
              ...(isCurrent ? styles.folderCurrent : {}),
            }}
          >
            <strong>{folder.name}</strong>
            <span style={styles.muted}>{folder.language}</span>
          </button>
        );
      })}
    </div>
  );
}
