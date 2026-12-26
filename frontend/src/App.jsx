import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import {
  Show,
  SignIn,
  UserButton,
  useAuth,
  useClerk,
  useUser,
} from "@clerk/react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Camera,
  CheckCircle2,
  CloudOff,
  Download,
  FileText,
  Folder,
  FolderOpen,
  HardDriveDownload,
  Loader2,
  Lock,
  LogOut,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Share2,
  Shield,
  Trash2,
  Upload,
  UserPlus,
  Users,
  WifiOff,
} from "lucide-react";
import logoIcon from "./assets/logo-icon.svg";
import { useToast } from "./components/AnimatedToast";
import DocumentThumbnail from "./components/DocumentThumbnail";
import UploadSuccessCheck from "./components/UploadSuccessCheck";
import { AppSplashLoader, VaultSkeleton } from "./components/VaultSkeleton";
import { apiFetch, uploadWithProgress } from "./services/apiClient";
import {
  getCachedVaultBootstrap,
  getOfflineDocument,
  listOfflineDocuments,
  removeOfflineDocument,
  saveCachedVaultBootstrap,
  saveDocumentOffline,
} from "./services/offlineStore";

const DeleteConfirmModal = lazy(() => import("./components/DeleteConfirmModal"));
const ImageToPdfStudio = lazy(() => import("./components/ImageToPdfStudio"));

export default function App() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  const { addToast } = useToast();

  const [online, setOnline] = useState(navigator.onLine);
  const [family, setFamily] = useState(null);
  const [pendingInvitation, setPendingInvitation] = useState(null);
  const [acceptingInvite, setAcceptingInvite] = useState(false);
  const [members, setMembers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [selectedMemberId, setSelectedMemberId] = useState(null);
  const [confirmRemoveMemberId, setConfirmRemoveMemberId] = useState(null);
  const [updatingRoleMemberId, setUpdatingRoleMemberId] = useState(null);
  const [removingMemberId, setRemovingMemberId] = useState(null);
  const [revokingInviteId, setRevokingInviteId] = useState(null);
  const [folders, setFolders] = useState([]);
  const [familyNameInput, setFamilyNameInput] = useState("");
  const [documents, setDocuments] = useState([]);
  const [offlineDocs, setOfflineDocs] = useState([]);

  // Navigation: MY_DOCS | FAMILY_SHARED | UPLOAD | OFFLINE
  const [navView, setNavView] = useState("FAMILY_SHARED");
  const [ownerMode, setOwnerMode] = useState(true);
  const [togglingMemberId, setTogglingMemberId] = useState(null);
  const [selectedFolderId, setSelectedFolderId] = useState("");
  const [uploadFolderId, setUploadFolderId] = useState("");
  const [newFolderName, setNewFolderName] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [visibility, setVisibility] = useState("FAMILY_SHARED");
  const [inviteEmail, setInviteEmail] = useState("");

  // Action & Loading States
  const [loading, setLoading] = useState(false);
  const [creatingFamily, setCreatingFamily] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [uploadingFileName, setUploadingFileName] = useState("");
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadBatch, setUploadBatch] = useState(null);
  const [uploadSuccessName, setUploadSuccessName] = useState("");
  const [uploadMode, setUploadMode] = useState("FILES");
  const [pendingUploadFiles, setPendingUploadFiles] = useState([]);
  const [pendingUploadName, setPendingUploadName] = useState("");
  const [showAllPendingFiles, setShowAllPendingFiles] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [openingId, setOpeningId] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [sharingId, setSharingId] = useState(null);
  const [openMenuDocId, setOpenMenuDocId] = useState(null);
  const [docToRename, setDocToRename] = useState(null);
  const [renameInput, setRenameInput] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [docToMoveFolder, setDocToMoveFolder] = useState(null);
  const [moveFolderId, setMoveFolderId] = useState("");
  const [movingFolder, setMovingFolder] = useState(false);
  const [savingOfflineId, setSavingOfflineId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [docToDelete, setDocToDelete] = useState(null);
  const [pendingDeleteIds, setPendingDeleteIds] = useState(() => new Set());

  const welcomedRef = useRef(false);
  const pendingDeletesRef = useRef(new Map());
  const preparedShareFilesRef = useRef(new Map());

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      addToast({ type: "success", title: "Back Online", message: "Connected to your family vault." });
    };
    const onOffline = () => {
      setOnline(false);
      addToast({ type: "warning", title: "Offline Mode", message: "You can still open documents saved offline." });
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [addToast]);

  async function refreshOffline() {
    const items = await listOfflineDocuments();
    setOfflineDocs(items);
  }

  async function loadVault(showWelcome = false) {
    await refreshOffline();
    if (!isLoaded || !isSignedIn) return;

    const userCacheKey = user?.id || "default";
    let hydratedFromCache = false;
    if (!family) {
      try {
        const cached = await getCachedVaultBootstrap(userCacheKey);
        if (cached?.family) {
          hydratedFromCache = true;
          setFamily(cached.family);
          setDocuments(cached.documents || []);
          setFolders(cached.folders || []);
          setMembers(cached.members || []);
          setInvitations(cached.invitations || []);
        }
      } catch {
        // Ignore cache read error
      }
    }

    if (!navigator.onLine) return;
    try {
      if (!hydratedFromCache && !family) {
        setLoading(true);
      }
      const data = await apiFetch("/vault/bootstrap", getToken);
      const fam = data.family;
      setFamily(fam);
      setPendingInvitation(null);
      setDocuments(data.documents || []);
      setFolders(data.folders || []);
      if (fam.role === "OWNER") {
        setMembers(data.members || []);
        setInvitations(data.invitations || []);
      }
      saveCachedVaultBootstrap(userCacheKey, data).catch(() => {});
      if (!fam.can_use_private_docs && navView === "MY_DOCS") {
        setNavView("FAMILY_SHARED");
      }
      if (showWelcome && !welcomedRef.current) {
        welcomedRef.current = true;
        addToast({
          type: "success",
          title: "Welcome Back",
          message: `Signed in to ${fam.name}.`,
          duration: 3000,
        });
      }
    } catch (err) {
      if (err.message.includes("do not belong to a family vault")) {
        setFamily(null);
        try {
          const pending = await apiFetch("/invitations/pending", getToken);
          setPendingInvitation(pending?.has_pending_invitation ? pending : null);
        } catch {
          setPendingInvitation(null);
        }
      } else {
        addToast({ type: "error", title: "Could Not Load Vault", message: err.message });
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (isLoaded && isSignedIn) {
      loadVault(true);
    }
    if (isLoaded && !isSignedIn) {
      welcomedRef.current = false;
    }
  }, [isLoaded, isSignedIn]);

  async function handleAcceptInvitation() {
    if (acceptingInvite) return;
    try {
      setAcceptingInvite(true);
      const fam = await apiFetch("/invitations/accept", getToken, { method: "POST" });
      setFamily(fam);
      setPendingInvitation(null);
      addToast({
        type: "success",
        title: "Joined Family Vault",
        message: `Welcome to ${fam.name}!`,
      });
      await loadVault();
    } catch (err) {
      addToast({ type: "error", title: "Could Not Join Vault", message: err.message });
    } finally {
      setAcceptingInvite(false);
    }
  }

  async function handleCreateFamily(e) {
    e.preventDefault();
    if (creatingFamily) return;
    try {
      setCreatingFamily(true);
      const fam = await apiFetch("/families", getToken, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: familyNameInput }),
      });
      setFamily(fam);
      addToast({ type: "success", title: "Vault Created", message: `"${fam.name}" is ready.` });
      await loadVault();
    } catch (err) {
      addToast({ type: "error", title: "Creation Failed", message: err.message });
    } finally {
      setCreatingFamily(false);
    }
  }

  async function processFilesUpload(fileList) {
    const files = Array.from(fileList || []).filter(Boolean);
    if (files.length === 0 || uploadingFileName) return;

    setUploadSuccessName("");
    let uploadedCount = 0;
    const failed = [];

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      setUploadingFileName(file.name);
      setUploadBatch({ current: i + 1, total: files.length });
      setUploadPercent(0);

      let b2ProgressTimer = null;
      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("visibility", visibility);
        if (uploadFolderId) {
          formData.append("folder_id", uploadFolderId);
        }

        await uploadWithProgress("/documents/upload", getToken, formData, (pct) => {
          const mapped = Math.min(45, Math.round(pct * 0.45));
          setUploadPercent((prev) => Math.max(prev, mapped));
          if (pct >= 100 && !b2ProgressTimer) {
            b2ProgressTimer = setInterval(() => {
              setUploadPercent((prev) => {
                if (prev >= 92) return 92;
                const step = prev < 75 ? 4 : 2;
                return Math.min(92, prev + step);
              });
            }, 150);
          }
        });

        if (b2ProgressTimer) clearInterval(b2ProgressTimer);
        setUploadPercent(100);
        uploadedCount += 1;
        await new Promise((r) => setTimeout(r, 150));
      } catch (err) {
        if (b2ProgressTimer) clearInterval(b2ProgressTimer);
        failed.push(`${file.name}: ${err.message}`);
      }
    }

    setUploadingFileName("");
    setUploadBatch(null);
    setUploadPercent(0);

    if (uploadedCount > 0) {
      const summaryLabel =
        uploadedCount === 1 ? files[0].name : `${uploadedCount} documents`;
      setUploadSuccessName(summaryLabel);
      addToast({
        type: failed.length > 0 ? "warning" : "success",
        title: failed.length > 0 ? "Partial Upload Complete" : "Documents Uploaded",
        message:
          failed.length > 0
            ? `${uploadedCount} uploaded, ${failed.length} failed (${failed[0]}).`
            : `${summaryLabel} saved safely.`,
      });
      await loadVault();
      setTimeout(() => {
        setUploadSuccessName("");
        setNavView(visibility === "PRIVATE" ? "MY_DOCS" : "FAMILY_SHARED");
      }, 1300);
    } else if (failed.length > 0) {
      addToast({ type: "error", title: "Upload Failed", message: failed[0] });
    }
  }

  function stageFilesForUpload(fileList) {
    const files = Array.from(fileList || []).filter(Boolean);
    if (files.length === 0 || uploadingFileName) return;
    setUploadSuccessName("");
    setPendingUploadFiles(files);
    setShowAllPendingFiles(false);
    if (files.length === 1) {
      setPendingUploadName(splitFilename(files[0].name).base);
    } else {
      setPendingUploadName("");
    }
  }

  function handleCancelPendingUpload() {
    setPendingUploadFiles([]);
    setPendingUploadName("");
    setShowAllPendingFiles(false);
  }

  function handleConfirmPendingUpload(e) {
    e.preventDefault();
    if (pendingUploadFiles.length === 0 || uploadingFileName) return;

    if (pendingUploadFiles.length === 1) {
      const original = pendingUploadFiles[0];
      const { ext } = splitFilename(original.name);
      let cleanBase = pendingUploadName.trim();
      if (!cleanBase) return;
      if (ext && cleanBase.toLowerCase().endsWith(ext.toLowerCase())) {
        cleanBase = cleanBase.slice(0, -ext.length).trim();
      }
      if (!cleanBase) return;
      const finalName = `${cleanBase}${ext}`;
      const finalFile =
        finalName === original.name
          ? original
          : new File([original], finalName, {
              type: original.type,
              lastModified: original.lastModified,
            });
      setPendingUploadFiles([]);
      setPendingUploadName("");
      processFilesUpload([finalFile]);
      return;
    }

    const batch = [...pendingUploadFiles];
    setPendingUploadFiles([]);
    setPendingUploadName("");
    setShowAllPendingFiles(false);
    processFilesUpload(batch);
  }

  function handleFileInputChange(e) {
    const files = e.target.files;
    if (files && files.length > 0) stageFilesForUpload(files);
    e.target.value = "";
  }

  function handleDrop(e) {
    e.preventDefault();
    setIsDragging(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) stageFilesForUpload(files);
  }

  async function handleOpenDocument(doc) {
    if (openingId === doc.id) return;
    try {
      setOpeningId(doc.id);
      const offlineHit = await getOfflineDocument(doc.id);
      if (!navigator.onLine && offlineHit) {
        const url = URL.createObjectURL(offlineHit.blob);
        window.open(url, "_blank", "noopener,noreferrer");
        addToast({ type: "info", title: "Opened Offline Copy", message: doc.original_filename });
        return;
      }

      const data = await apiFetch(`/documents/${doc.id}/download-url`, getToken);
      window.open(data.download_url, "_blank", "noopener,noreferrer");
    } catch (err) {
      addToast({ type: "error", title: "Could Not Open Document", message: err.message });
    } finally {
      setOpeningId(null);
    }
  }

  async function handleDownloadDocument(doc) {
    if (downloadingId === doc.id) return;
    try {
      setDownloadingId(doc.id);
      let blob = null;
      const offlineHit = await getOfflineDocument(doc.id);
      if (offlineHit?.blob) {
        blob = offlineHit.blob;
      } else {
        if (!navigator.onLine) {
          throw new Error("Connect to the internet or save this document offline first.");
        }
        const data = await apiFetch(`/documents/${doc.id}/download-url`, getToken);
        const res = await fetch(data.download_url);
        if (!res.ok) throw new Error("Failed to download document.");
        blob = await res.blob();
      }
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = doc.original_filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      addToast({
        type: "success",
        title: "Download Started",
        message: `Saving "${doc.original_filename}" to your device.`,
      });
    } catch (err) {
      addToast({ type: "error", title: "Download Failed", message: err.message });
    } finally {
      setDownloadingId(null);
    }
  }

  function splitFilename(filename) {
    const raw = filename || "";
    const dotIdx = raw.lastIndexOf(".");
    if (dotIdx > 0 && dotIdx < raw.length - 1) {
      return { base: raw.slice(0, dotIdx), ext: raw.slice(dotIdx) };
    }
    return { base: raw, ext: "" };
  }

  function openRenameModal(doc) {
    setDocToRename(doc);
    const { base } = splitFilename(doc.original_filename);
    setRenameInput(base);
  }

  async function handleRenameDocument(e) {
    e.preventDefault();
    if (!docToRename || renaming) return;
    const { ext } = splitFilename(docToRename.original_filename);
    let cleanBase = renameInput.trim();
    if (!cleanBase) return;
    if (ext && cleanBase.toLowerCase().endsWith(ext.toLowerCase())) {
      cleanBase = cleanBase.slice(0, -ext.length).trim();
    }
    if (!cleanBase) return;
    const nextName = `${cleanBase}${ext}`;

    try {
      setRenaming(true);
      const updated = await apiFetch(`/documents/${docToRename.id}`, getToken, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ original_filename: nextName }),
      });
      setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setOfflineDocs((prev) => prev.map((d) => (d.id === updated.id ? { ...d, original_filename: updated.original_filename } : d)));
      setDocToRename(null);
      setRenameInput("");
      addToast({
        type: "success",
        title: "Document Renamed",
        message: `Renamed to "${updated.original_filename}".`,
      });
    } catch (err) {
      addToast({ type: "error", title: "Rename Failed", message: err.message });
    } finally {
      setRenaming(false);
    }
  }

  function openMoveFolderModal(doc) {
    setDocToMoveFolder(doc);
    setMoveFolderId(doc.folder_id || "");
  }

  async function handleMoveFolder(e) {
    e.preventDefault();
    if (!docToMoveFolder || movingFolder) return;
    try {
      setMovingFolder(true);
      const updated = await apiFetch(`/documents/${docToMoveFolder.id}`, getToken, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folder_id: moveFolderId || null }),
      });
      setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setDocToMoveFolder(null);
      setMoveFolderId("");
      const folderLabel = updated.folder_id ? folderNameById[updated.folder_id] || "Folder" : "No Folder";
      addToast({
        type: "success",
        title: "Folder Updated",
        message: `"${updated.original_filename}" moved to ${folderLabel}.`,
      });
    } catch (err) {
      addToast({ type: "error", title: "Move Failed", message: err.message });
    } finally {
      setMovingFolder(false);
    }
  }

  async function handleShareDocument(doc) {
    if (sharingId === doc.id) return;

    const cachedFile = preparedShareFilesRef.current.get(doc.id);
    if (cachedFile && navigator.canShare && navigator.canShare({ files: [cachedFile] })) {
      try {
        await navigator.share({
          files: [cachedFile],
          title: doc.original_filename,
        });
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }

    try {
      setSharingId(doc.id);
      let blob = null;
      const offlineHit = await getOfflineDocument(doc.id);
      if (offlineHit?.blob) {
        blob = offlineHit.blob;
      } else {
        if (!navigator.onLine) {
          throw new Error("Connect to the internet or save this document offline first.");
        }
        const data = await apiFetch(`/documents/${doc.id}/download-url`, getToken);
        const res = await fetch(data.download_url);
        if (!res.ok) throw new Error("Failed to download document for sharing.");
        blob = await res.blob();
      }

      const file = new File([blob], doc.original_filename, {
        type: doc.mime_type || blob.type || "application/octet-stream",
      });
      preparedShareFilesRef.current.set(doc.id, file);

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: doc.original_filename,
          });
          return;
        } catch (shareErr) {
          if (shareErr?.name === "AbortError") return;
          if (
            shareErr?.name === "NotAllowedError" ||
            String(shareErr?.message || "").toLowerCase().includes("gesture")
          ) {
            addToast({
              type: "info",
              title: "Ready to Share",
              message: `File ready! Tap Share again on "${doc.original_filename}" to open WhatsApp.`,
              duration: 6000,
            });
            return;
          }
          throw shareErr;
        }
      }

      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = doc.original_filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      addToast({
        type: "info",
        title: "Downloaded to Device",
        message: `"${doc.original_filename}" downloaded—you can now attach it in WhatsApp.`,
      });
    } catch (err) {
      if (err?.name === "AbortError") return;
      addToast({ type: "error", title: "Share Failed", message: err.message });
    } finally {
      setSharingId(null);
    }
  }

  async function handleSaveOffline(doc) {
    if (savingOfflineId === doc.id) return;
    try {
      setSavingOfflineId(doc.id);
      const data = await apiFetch(`/documents/${doc.id}/download-url`, getToken);
      const res = await fetch(data.download_url);
      if (!res.ok) throw new Error("Failed to download document for offline storage.");
      const blob = await res.blob();
      await saveDocumentOffline(doc, blob);
      await refreshOffline();
      addToast({
        type: "success",
        title: "Saved Offline",
        message: `"${doc.original_filename}" is now available without internet.`,
      });
    } catch (err) {
      addToast({ type: "error", title: "Offline Save Failed", message: err.message });
    } finally {
      setSavingOfflineId(null);
    }
  }

  async function handleRemoveOffline(doc) {
    try {
      await removeOfflineDocument(doc.id);
      await refreshOffline();
      addToast({
        type: "info",
        title: "Removed Offline Copy",
        message: `"${doc.original_filename}" removed from this device.`,
      });
    } catch (err) {
      addToast({ type: "error", title: "Remove Failed", message: err.message });
    }
  }

  function handleUndoDelete(doc) {
    const timer = pendingDeletesRef.current.get(doc.id);
    if (timer) {
      clearTimeout(timer);
      pendingDeletesRef.current.delete(doc.id);
    }
    setPendingDeleteIds((prev) => {
      const next = new Set(prev);
      next.delete(doc.id);
      return next;
    });
    addToast({
      type: "success",
      title: "Delete Cancelled",
      message: `"${doc.original_filename}" was restored.`,
    });
  }

  function handleConfirmDelete(doc) {
    setDocToDelete(null);
    if (pendingDeletesRef.current.has(doc.id)) return;

    setPendingDeleteIds((prev) => new Set(prev).add(doc.id));

    const timer = setTimeout(async () => {
      pendingDeletesRef.current.delete(doc.id);
      try {
        setDeletingId(doc.id);
        await apiFetch(`/documents/${doc.id}`, getToken, { method: "DELETE" });
        await removeOfflineDocument(doc.id);
        setDocuments((prev) => prev.filter((item) => item.id !== doc.id));
        await refreshOffline();
      } catch (err) {
        addToast({ type: "error", title: "Delete Failed", message: err.message });
      } finally {
        setPendingDeleteIds((prev) => {
          const next = new Set(prev);
          next.delete(doc.id);
          return next;
        });
        setDeletingId(null);
      }
    }, 10000);

    pendingDeletesRef.current.set(doc.id, timer);

    addToast({
      type: "warning",
      title: "Deleting in 10s",
      message: `"${doc.original_filename}" will be deleted.`,
      duration: 10000,
      action: {
        label: "Undo",
        onClick: () => handleUndoDelete(doc),
      },
    });
  }

  async function handleInvite(e) {
    e.preventDefault();
    if (inviting) return;
    try {
      setInviting(true);
      const created = await apiFetch("/families/me/invitations", getToken, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail }),
      });
      setInvitations((prev) => [created, ...prev.filter((i) => i.id !== created.id)]);
      if (created?.delivery_mode === "provisioned") {
        addToast({
          type: "success",
          title: "Family Member Approved",
          message: `${inviteEmail} can now open ${window.location.origin} and sign in with their email verification code.`,
        });
      } else {
        addToast({
          type: "success",
          title: "Invitation Sent",
          message: `Invited ${inviteEmail} to your family vault.`,
        });
      }
      setInviteEmail("");
    } catch (err) {
      addToast({ type: "error", title: "Invite Failed", message: err.message });
    } finally {
      setInviting(false);
    }
  }

  async function handleTogglePrivateAccess(member) {
    if (togglingMemberId === member.id) return;
    const nextVal = !member.can_use_private_docs;
    try {
      setTogglingMemberId(member.id);
      const updated = await apiFetch(
        `/families/me/members/${member.id}/private-access`,
        getToken,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ can_use_private_docs: nextVal }),
        }
      );
      setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      addToast({
        type: "success",
        title: "Access Updated",
        message: `Private documents ${nextVal ? "enabled" : "disabled"} for ${member.email}.`,
      });
    } catch (err) {
      addToast({ type: "error", title: "Update Failed", message: err.message });
    } finally {
      setTogglingMemberId(null);
    }
  }

  async function handleToggleRole(member) {
    if (updatingRoleMemberId === member.id) return;
    const nextRole = member.role === "OWNER" ? "MEMBER" : "OWNER";
    try {
      setUpdatingRoleMemberId(member.id);
      const updated = await apiFetch(
        `/families/me/members/${member.id}/role`,
        getToken,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: nextRole }),
        }
      );
      setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      addToast({
        type: "success",
        title: "Role Updated",
        message:
          nextRole === "OWNER"
            ? `${member.email} is now a Co-Owner.`
            : `${member.email} is now a standard Member.`,
      });
    } catch (err) {
      addToast({ type: "error", title: "Role Update Failed", message: err.message });
    } finally {
      setUpdatingRoleMemberId(null);
    }
  }

  async function handleRemoveMember(member) {
    if (removingMemberId === member.id) return;
    try {
      setRemovingMemberId(member.id);
      await apiFetch(`/families/me/members/${member.id}`, getToken, {
        method: "DELETE",
      });
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      setSelectedMemberId(null);
      setConfirmRemoveMemberId(null);
      addToast({
        type: "success",
        title: "Member Removed",
        message: `${member.email} no longer has access to ${family?.name}.`,
      });
    } catch (err) {
      addToast({ type: "error", title: "Remove Failed", message: err.message });
    } finally {
      setRemovingMemberId(null);
    }
  }

  async function handleRevokeInvitation(inv) {
    if (revokingInviteId === inv.id) return;
    try {
      setRevokingInviteId(inv.id);
      const updated = await apiFetch(
        `/families/me/invitations/${inv.id}/revoke`,
        getToken,
        { method: "POST" }
      );
      setInvitations((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
      addToast({
        type: "success",
        title: "Invitation Revoked",
        message: `Cancelled invitation for ${inv.email}.`,
      });
    } catch (err) {
      addToast({ type: "error", title: "Revoke Failed", message: err.message });
    } finally {
      setRevokingInviteId(null);
    }
  }

  async function handleCreateFolder(e) {
    e.preventDefault();
    if (creatingFolder || !newFolderName.trim()) return;
    try {
      setCreatingFolder(true);
      const created = await apiFetch("/folders", getToken, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newFolderName.trim(),
          visibility: "FAMILY_SHARED",
        }),
      });
      setFolders((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setNewFolderName("");
      addToast({
        type: "success",
        title: "Folder Created",
        message: `"${created.name}" is now available for everyone.`,
      });
    } catch (err) {
      addToast({ type: "error", title: "Could Not Create Folder", message: err.message });
    } finally {
      setCreatingFolder(false);
    }
  }

  async function handleDeleteFolder(folder) {
    try {
      await apiFetch(`/folders/${folder.id}`, getToken, { method: "DELETE" });
      setFolders((prev) => prev.filter((f) => f.id !== folder.id));
      if (selectedFolderId === folder.id) setSelectedFolderId("");
      if (uploadFolderId === folder.id) setUploadFolderId("");
      addToast({
        type: "info",
        title: "Folder Deleted",
        message: `"${folder.name}" removed.`,
      });
    } catch (err) {
      addToast({ type: "error", title: "Delete Failed", message: err.message });
    }
  }

  const isOwner = family?.role === "OWNER";
  const canUsePrivate = Boolean(family?.can_use_private_docs);
  const sharedFolders = folders.filter((f) => f.visibility === "FAMILY_SHARED");
  const folderNameById = useMemo(
    () => Object.fromEntries(folders.map((f) => [f.id, f.name])),
    [folders]
  );
  const privateCount = documents.filter(
    (d) => d.visibility === "PRIVATE" && !pendingDeleteIds.has(d.id)
  ).length;
  const sharedCount = documents.filter(
    (d) => d.visibility === "FAMILY_SHARED" && !pendingDeleteIds.has(d.id)
  ).length;
  const offlineIds = new Set(offlineDocs.map((d) => d.id));
  const totalUsedBytes = useMemo(
    () => documents.reduce((acc, d) => acc + (Number(d.file_size) || 0), 0),
    [documents]
  );
  const storageUsedText = useMemo(() => {
    if (totalUsedBytes < 1024 * 1024) {
      return `${Math.round(totalUsedBytes / 1024)} KB`;
    }
    if (totalUsedBytes < 1024 * 1024 * 1024) {
      return `${(totalUsedBytes / (1024 * 1024)).toFixed(1)} MB`;
    }
    return `${(totalUsedBytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }, [totalUsedBytes]);

  const displayedDocs = useMemo(() => {
    const source =
      navView === "OFFLINE"
        ? offlineDocs
        : documents.filter(
            (d) =>
              !pendingDeleteIds.has(d.id) &&
              (navView === "FAMILY_SHARED"
                ? d.visibility === "FAMILY_SHARED"
                : d.visibility === "PRIVATE")
          );

    const byFolder =
      navView !== "OFFLINE" && selectedFolderId
        ? source.filter((d) => d.folder_id === selectedFolderId)
        : source;

    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? byFolder.filter((d) => d.original_filename.toLowerCase().includes(q))
      : byFolder;

    return [...filtered].sort((a, b) => {
      if (sortBy === "name") {
        return a.original_filename.localeCompare(b.original_filename);
      }
      return new Date(b.created_at || b.saved_at) - new Date(a.created_at || a.saved_at);
    });
  }, [documents, offlineDocs, navView, selectedFolderId, searchQuery, sortBy, pendingDeleteIds]);

  const renderProfileButton = () => (
    <UserButton>
      {online && isOwner && (
        <UserButton.MenuItems>
          {ownerMode && (
            <UserButton.Action
              label="Invite Family Member"
              labelIcon={<UserPlus className="w-4 h-4" />}
              open="invite-family"
            />
          )}
          <UserButton.Action
            label="Owner & Private Docs"
            labelIcon={<Shield className="w-4 h-4" />}
            open="owner-controls"
          />
        </UserButton.MenuItems>
      )}
      {online && isOwner && ownerMode && (
        <UserButton.UserProfilePage
          label="Invite Family"
          url="invite-family"
          labelIcon={<UserPlus className="w-4 h-4" />}
        >
          <div className="p-2">
            <h2 className="text-[20px] font-bold text-[#0F172A]">Invite Family Member</h2>
            <p className="mt-1 text-[14px] text-[#475569]">
              Send an invitation email so a family member can join {family?.name}.
            </p>
            <form onSubmit={handleInvite} className="mt-4 flex flex-col gap-3">
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="Enter family member email..."
                className="w-full min-h-12 rounded-xl border-2 border-[#E2E8F0] px-4 py-2 text-[15px]"
              />
              <button
                type="submit"
                disabled={inviting}
                className="min-h-12 rounded-xl bg-[#4F46E5] px-5 py-2.5 text-[15px] font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                {inviting && <Loader2 className="w-4 h-4 animate-spin" />}
                {inviting ? "Sending Invite..." : "Send Invite"}
              </button>
            </form>

            <div className="mt-6">
              <h3 className="text-[15px] font-bold text-[#0F172A]">
                Family Members &amp; Invitations
              </h3>
              <p className="mt-0.5 text-[12px] text-[#475569]">
                Click an active member&apos;s email to manage Co-Owner, Private Docs, or remove access.
              </p>

              <div className="mt-3 flex flex-col gap-2">
                {members.map((member) => {
                  const isSelf =
                    member.email.toLowerCase() ===
                    (user?.primaryEmailAddress?.emailAddress || "").toLowerCase();
                  const isCoOwner = member.role === "OWNER";
                  const expanded = selectedMemberId === member.id;
                  const roleBusy = updatingRoleMemberId === member.id;
                  const privBusy = togglingMemberId === member.id;
                  const removeBusy = removingMemberId === member.id;

                  return (
                    <div
                      key={member.id}
                      className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMemberId(expanded ? null : member.id);
                          setConfirmRemoveMemberId(null);
                        }}
                        className="w-full p-3 flex items-center justify-between gap-2 text-left hover:bg-[#F8FAFC] transition"
                      >
                        <div className="min-w-0">
                          <p className="text-[14px] font-semibold text-[#0F172A] truncate">
                            {member.email}
                            {isSelf ? " (You)" : ""}
                          </p>
                          <p className="text-[12px] text-[#475569] truncate">
                            {member.full_name || "Family Member"} •{" "}
                            {isCoOwner ? "Co-Owner (Admin)" : "Member"}
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[12px] font-semibold shrink-0">
                          Active
                        </span>
                      </button>

                      {expanded && (
                        <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] p-3 flex flex-col gap-3">
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <p className="text-[13px] font-semibold text-[#0F172A]">
                                Co-Owner / Admin Permission
                              </p>
                              <p className="text-[11px] text-[#475569]">
                                Can invite members, manage folders, and edit permissions.
                              </p>
                            </div>
                            {isSelf ? (
                              <span className="px-2.5 py-1 rounded-full bg-[#EEF2FF] text-[#4F46E5] text-[11px] font-semibold shrink-0">
                                Owner (You)
                              </span>
                            ) : (
                              <button
                                type="button"
                                role="switch"
                                disabled={roleBusy}
                                aria-checked={isCoOwner}
                                onClick={() => handleToggleRole(member)}
                                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors disabled:opacity-50 ${
                                  isCoOwner ? "bg-[#4F46E5]" : "bg-slate-300"
                                }`}
                              >
                                <span
                                  className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition ${
                                    isCoOwner ? "translate-x-5" : "translate-x-0"
                                  }`}
                                />
                              </button>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <p className="text-[13px] font-semibold text-[#0F172A]">
                                Private Documents (&ldquo;My Documents&rdquo;)
                              </p>
                              <p className="text-[11px] text-[#475569]">
                                Allow personal private document storage.
                              </p>
                            </div>
                            {isCoOwner ? (
                              <span className="px-2.5 py-1 rounded-full bg-[#EEF2FF] text-[#4F46E5] text-[11px] font-semibold shrink-0">
                                Always On
                              </span>
                            ) : (
                              <button
                                type="button"
                                role="switch"
                                disabled={privBusy}
                                aria-checked={member.can_use_private_docs}
                                onClick={() => handleTogglePrivateAccess(member)}
                                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors disabled:opacity-50 ${
                                  member.can_use_private_docs ? "bg-[#16A34A]" : "bg-slate-300"
                                }`}
                              >
                                <span
                                  className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition ${
                                    member.can_use_private_docs ? "translate-x-5" : "translate-x-0"
                                  }`}
                                />
                              </button>
                            )}
                          </div>

                          {!isSelf && (
                            <div className="pt-2 border-t border-[#E2E8F0]">
                              {confirmRemoveMemberId === member.id ? (
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[12px] font-semibold text-rose-700">
                                    Remove {member.email}?
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setConfirmRemoveMemberId(null)}
                                      className="px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white text-[12px] font-semibold text-[#334155]"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      disabled={removeBusy}
                                      onClick={() => handleRemoveMember(member)}
                                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-[12px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50 inline-flex items-center gap-1"
                                    >
                                      {removeBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                                      Confirm Remove
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmRemoveMemberId(member.id)}
                                  className="w-full py-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-[13px] font-semibold hover:bg-rose-100 inline-flex items-center justify-center gap-1.5"
                                >
                                  <Trash2 className="w-4 h-4" />
                                  Remove Member
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {invitations
                  .filter(
                    (inv) =>
                      inv.status !== "ACCEPTED" &&
                      !members.some((m) => m.email.toLowerCase() === inv.email.toLowerCase())
                  )
                  .map((inv) => {
                    const isPending = inv.status === "PENDING";
                    const revoking = revokingInviteId === inv.id;
                    return (
                      <div
                        key={inv.id}
                        className="rounded-xl border border-[#E2E8F0] bg-white p-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-[14px] font-semibold text-[#0F172A] truncate">
                            {inv.email}
                          </p>
                          <p className="text-[12px] text-[#475569]">
                            {isPending
                              ? "Has not logged in yet"
                              : `Invitation ${inv.status.toLowerCase()}`}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[12px] font-semibold border ${
                              isPending
                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                : "bg-slate-100 text-slate-600 border-slate-200"
                            }`}
                          >
                            {isPending ? "Pending" : inv.status}
                          </span>
                          {isPending && (
                            <button
                              type="button"
                              disabled={revoking}
                              onClick={() => handleRevokeInvitation(inv)}
                              className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 text-[12px] font-semibold hover:bg-rose-50 disabled:opacity-50"
                            >
                              {revoking ? "..." : "Revoke"}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        </UserButton.UserProfilePage>
      )}
      {online && isOwner && (
        <UserButton.UserProfilePage
          label="Owner & Private Docs"
          url="owner-controls"
          labelIcon={<Shield className="w-4 h-4" />}
        >
          <div className="p-2 flex flex-col gap-5">
            <div className="flex items-center justify-between gap-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <div>
                <h3 className="text-[16px] font-bold text-[#0F172A]">Owner Mode</h3>
                <p className="text-[13px] text-[#475569]">
                  Enable owner controls and family invitations.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={ownerMode}
                onClick={() => {
                  const next = !ownerMode;
                  setOwnerMode(next);
                  addToast({
                    type: "info",
                    title: next ? "Owner Mode Enabled" : "Owner Mode Disabled",
                    message: next
                      ? "Owner controls and invitations are active."
                      : "Switched to standard member view.",
                  });
                }}
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  ownerMode ? "bg-[#4F46E5]" : "bg-slate-300"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition ${
                    ownerMode ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {ownerMode && (
              <div>
                <h3 className="text-[16px] font-bold text-[#0F172A]">
                  Private Document Access (&ldquo;My Documents&rdquo;)
                </h3>
                <p className="mt-0.5 text-[13px] text-[#475569]">
                  Turn on Private Documents only for family members who need it.
                </p>
                <div className="mt-3 flex flex-col gap-2">
                  {members.map((member) => {
                    const isMemberOwner = member.role === "OWNER";
                    const busy = togglingMemberId === member.id;
                    return (
                      <div
                        key={member.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-3"
                      >
                        <div className="min-w-0">
                          <p className="text-[14px] font-semibold text-[#0F172A] truncate">
                            {member.full_name || member.email}
                          </p>
                          <p className="text-[12px] text-[#475569] truncate">
                            {member.email} • {member.role}
                          </p>
                        </div>
                        {isMemberOwner ? (
                          <span className="px-2.5 py-1 rounded-full bg-[#EEF2FF] text-[#4F46E5] text-[12px] font-semibold shrink-0">
                            Always On
                          </span>
                        ) : (
                          <button
                            type="button"
                            role="switch"
                            disabled={busy}
                            aria-checked={member.can_use_private_docs}
                            onClick={() => handleTogglePrivateAccess(member)}
                            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors disabled:opacity-50 ${
                              member.can_use_private_docs ? "bg-[#16A34A]" : "bg-slate-300"
                            }`}
                          >
                            <span
                              className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition ${
                                member.can_use_private_docs ? "translate-x-5" : "translate-x-0"
                              }`}
                            />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {ownerMode && (
              <div>
                <h3 className="text-[16px] font-bold text-[#0F172A]">
                  Family Folders (Whose Document)
                </h3>
                <p className="mt-0.5 text-[13px] text-[#475569]">
                  Create folders like &ldquo;General&rdquo; or family member names. Saved privately in your database.
                </p>
                <form onSubmit={handleCreateFolder} className="mt-3 flex gap-2">
                  <input
                    type="text"
                    required
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="e.g. General, Mom, Dad..."
                    className="flex-1 min-h-11 rounded-xl border border-[#E2E8F0] px-3 py-2 text-[14px]"
                  />
                  <button
                    type="submit"
                    disabled={creatingFolder}
                    className="min-h-11 rounded-xl bg-[#4F46E5] px-4 py-2 text-[14px] font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60 inline-flex items-center gap-1.5 shrink-0"
                  >
                    {creatingFolder ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    Add
                  </button>
                </form>
                {sharedFolders.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {sharedFolders.map((folder) => (
                      <span
                        key={folder.id}
                        className="inline-flex items-center gap-2 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-[13px] font-semibold text-[#0F172A]"
                      >
                        <Folder className="w-3.5 h-3.5 text-[#4F46E5]" />
                        {folder.name}
                        <button
                          type="button"
                          aria-label={`Delete folder ${folder.name}`}
                          onClick={() => handleDeleteFolder(folder)}
                          className="text-[#B91C1C] hover:text-red-800"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </UserButton.UserProfilePage>
      )}
    </UserButton>
  );

  if (!isLoaded) {
    return <AppSplashLoader />;
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col lg:flex-row overflow-x-hidden">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex w-[280px] shrink-0 bg-white border-r border-[#E2E8F0] min-h-screen flex-col justify-between p-6 sticky top-0 h-screen">
        <div className="flex flex-col gap-7">
          <div className="flex items-center gap-3.5">
            <img src={logoIcon} alt="Swami Nilaya" className="w-11 h-11 shrink-0" />
            <div className="flex flex-col">
              <span className="text-[20px] font-semibold text-[#0F172A] leading-tight">
                Swami Nilaya
              </span>
              <span className="text-[14px] font-medium text-[#475569]">Family Vault</span>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span
              role="status"
              className={`inline-flex items-center gap-2 self-start px-3.5 py-1.5 rounded-full text-[14px] font-semibold transition-colors ${
                online
                  ? "bg-[#DCFCE7] text-[#14532D]"
                  : "bg-[#FEF3C7] text-[#78350F]"
              }`}
            >
              {online ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <WifiOff className="w-4 h-4 shrink-0" />
              )}
              {online ? "Online — Vault Ready" : "Offline Mode"}
            </span>
            <Show when="signed-in">
              {family && (
                <span className="text-[13px] font-semibold text-[#475569] pl-1 tabular-nums">
                  Storage: {storageUsedText} / 10 GB
                </span>
              )}
            </Show>
          </div>

          <Show when="signed-in">
            <nav aria-label="Primary" className="flex flex-col gap-2">
              {[
                ...(canUsePrivate ? [{ id: "MY_DOCS", label: "My Documents", icon: FolderOpen }] : []),
                { id: "FAMILY_SHARED", label: "Family Shared", icon: Users },
                { id: "UPLOAD", label: "Upload Document", icon: Upload },
                { id: "OFFLINE", label: `Saved Offline (${offlineDocs.length})`, icon: HardDriveDownload },
              ].map((item) => {
                const Icon = item.icon;
                const active = navView === item.id;
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setNavView(item.id)}
                    className={`flex items-center gap-3.5 min-h-14 px-4 py-3 rounded-xl text-[18px] font-semibold transition-colors ${
                      active
                        ? "bg-[#4F46E5] text-white shadow-sm"
                        : "text-[#0F172A] hover:bg-[#F1F5F9]"
                    }`}
                  >
                    <Icon className="w-6 h-6 shrink-0" />
                    <span>{item.label}</span>
                  </motion.button>
                );
              })}
            </nav>
          </Show>
        </div>

        <Show when="signed-in">
          <div className="pt-6 border-t border-[#E2E8F0] flex flex-col gap-4">
            <div className="flex items-center gap-3">
              {renderProfileButton()}
              <div className="min-w-0">
                <p className="text-[16px] font-semibold text-[#0F172A] truncate">
                  {user?.fullName || user?.primaryEmailAddress?.emailAddress || "Family Member"}
                </p>
                <p className="text-[14px] text-[#475569]">
                  {family ? `${family.role}` : "Invited Member"}
                </p>
              </div>
            </div>
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => signOut()}
              className="inline-flex items-center justify-center gap-2.5 w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-white border border-[#E2E8F0] text-[#0F172A] hover:bg-[#F1F5F9] text-[16px] font-semibold"
            >
              <LogOut className="w-5 h-5" />
              <span>Log Out</span>
            </motion.button>
          </div>
        </Show>
      </aside>

      {/* Mobile Header */}
      <header className="lg:hidden bg-white/95 backdrop-blur-sm border-b border-[#E2E8F0] px-[12px] py-[8px] flex items-center justify-between gap-2 sticky top-0 z-20">
        <div className="flex items-center gap-[8px] min-w-0">
          <img src={logoIcon} alt="Swami Nilaya" className="w-[28px] h-[28px] shrink-0" />
          <span className="text-[16px] font-bold text-[#0F172A] leading-tight truncate">
            Swami Nilaya
          </span>
        </div>
        <div className="flex items-center gap-[6px] shrink-0">
          <Show when="signed-in">
            {family && (
              <span
                title="Vault storage used out of 10 GB free limit"
                className="inline-flex items-center px-[7px] py-[2px] rounded-full bg-[#F1F5F9] border border-[#E2E8F0] text-[11px] font-semibold text-[#334155] tabular-nums whitespace-nowrap"
              >
                {storageUsedText} / 10 GB
              </span>
            )}
          </Show>
          <span
            className={`inline-flex items-center px-[8px] py-[2px] rounded-full text-[11px] font-semibold ${
              online ? "bg-[#DCFCE7] text-[#14532D]" : "bg-[#FEF3C7] text-[#78350F]"
            }`}
          >
            {online ? "Online" : "Offline"}
          </span>
          <Show when="signed-in">
            {renderProfileButton()}
          </Show>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0 px-[12px] py-[10px] sm:p-8 lg:p-10 pb-[74px] lg:pb-10">
        <div className="max-w-[1040px] mx-auto flex flex-col gap-[12px] sm:gap-6">
          <Show when="signed-out">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="flex flex-col items-center justify-center py-10 gap-5"
            >
              <div className="text-center max-w-md">
                <h1 className="text-[28px] font-bold text-[#0F172A]">Welcome to Swami Nilaya</h1>
                <p className="mt-2 text-[16px] text-[#475569]">
                  Private, invitation-only family document vault. Sign in with your invited email address.
                </p>
              </div>
              <SignIn routing="hash" />
            </motion.div>
          </Show>

          <Show when="signed-in">
            {loading && !family ? (
              <VaultSkeleton />
            ) : !family && online && !loading && pendingInvitation ? (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="max-w-lg mx-auto bg-white rounded-2xl border-2 border-[#C7D2FE] p-7 shadow-sm text-center"
              >
                <div className="w-14 h-14 mx-auto rounded-2xl bg-[#EEF2FF] text-[#4F46E5] flex items-center justify-center mb-4">
                  <Users className="w-7 h-7" />
                </div>
                <h1 className="text-[24px] font-bold text-[#0F172A]">
                  Join {pendingInvitation.family_name}
                </h1>
                <p className="mt-2 text-[16px] text-[#475569]">
                  You have been invited to join this family document vault. Tap below to enter.
                </p>
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="button"
                  disabled={acceptingInvite}
                  onClick={handleAcceptInvitation}
                  className="mt-6 w-full min-h-14 rounded-xl bg-[#4F46E5] px-6 py-3 text-[18px] font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60 inline-flex items-center justify-center gap-2"
                >
                  {acceptingInvite && <Loader2 className="w-5 h-5 animate-spin" />}
                  {acceptingInvite ? "Joining Vault..." : "Join Family Vault"}
                </motion.button>
              </motion.div>
            ) : !family && online && !loading ? (
              <motion.form
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                onSubmit={handleCreateFamily}
                className="max-w-lg mx-auto bg-white rounded-2xl border-2 border-[#E2E8F0] p-7 shadow-sm"
              >
                <h1 className="text-[24px] font-bold text-[#0F172A]">Create Your Family Vault</h1>
                <p className="mt-2 text-[16px] text-[#475569]">
                  Give your family locker a name to start storing private and shared documents.
                </p>
                <input
                  type="text"
                  required
                  value={familyNameInput}
                  onChange={(e) => setFamilyNameInput(e.target.value)}
                  placeholder="e.g., Swami Family"
                  className="mt-5 w-full min-h-14 rounded-xl border-2 border-[#E2E8F0] px-4 py-3 text-[16px]"
                />
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="submit"
                  disabled={creatingFamily}
                  className="mt-4 w-full min-h-14 rounded-xl bg-[#4F46E5] px-6 py-3 text-[18px] font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60 inline-flex items-center justify-center gap-2"
                >
                  {creatingFamily && <Loader2 className="w-5 h-5 animate-spin" />}
                  {creatingFamily ? "Creating Vault..." : "Create Family Vault"}
                </motion.button>
              </motion.form>
            ) : (
              <motion.div
                key={navView}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="flex flex-col gap-[12px] sm:gap-6"
              >
                {/* Page Header + Inline Search */}
                <header className="flex items-center justify-between gap-[10px] min-w-0">
                  <h1 className="text-[18px] sm:text-[26px] lg:text-[30px] font-bold text-[#0F172A] leading-tight shrink-0">
                    {navView === "FAMILY_SHARED"
                      ? "Family Shared"
                      : navView === "UPLOAD"
                      ? "Upload Document"
                      : navView === "OFFLINE"
                      ? "Offline Docs"
                      : "My Documents"}
                  </h1>
                  {navView !== "UPLOAD" && (
                    <div className="relative flex items-center flex-1 min-w-0 max-w-[320px]">
                      <Search className="w-[16px] h-[16px] text-[#475569] absolute left-[10px] pointer-events-none" />
                      <input
                        type="search"
                        aria-label="Search documents"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search..."
                        className="w-full h-[38px] pl-[32px] pr-[10px] rounded-xl bg-white border border-[#CBD5E1] text-[14px] focus:border-[#4F46E5] focus:outline-none"
                      />
                    </div>
                  )}
                </header>

                {/* Upload Panel */}
                {navView === "UPLOAD" && online && (
                  <section className="bg-white rounded-2xl border-2 border-[#E2E8F0] p-6 sm:p-8 shadow-sm flex flex-col gap-6">
                    {canUsePrivate && (
                      <div>
                        <label className="block text-[16px] font-semibold text-[#0F172A] mb-2">
                          Who can see this document?
                        </label>
                        <div className="grid sm:grid-cols-2 gap-3">
                          <motion.button
                            whileTap={{ scale: 0.98 }}
                            type="button"
                            onClick={() => setVisibility("FAMILY_SHARED")}
                            className={`flex items-center gap-3 p-4 rounded-xl border-2 text-left transition-colors ${
                              visibility === "FAMILY_SHARED"
                                ? "border-[#2563EB] bg-[#EFF6FF]"
                                : "border-[#E2E8F0] bg-white"
                            }`}
                          >
                            <Users className="w-6 h-6 text-[#2563EB] shrink-0" />
                            <div>
                              <p className="text-[16px] font-semibold text-[#0F172A]">Share with Family</p>
                              <p className="text-[14px] text-[#475569]">Invited family members can view</p>
                            </div>
                          </motion.button>

                          <motion.button
                            whileTap={{ scale: 0.98 }}
                            type="button"
                            onClick={() => setVisibility("PRIVATE")}
                            className={`flex items-center gap-3 p-4 rounded-xl border-2 text-left transition-colors ${
                              visibility === "PRIVATE"
                                ? "border-[#4F46E5] bg-[#EEF2FF]"
                                : "border-[#E2E8F0] bg-white"
                            }`}
                          >
                            <Lock className="w-6 h-6 text-[#4F46E5] shrink-0" />
                            <div>
                              <p className="text-[16px] font-semibold text-[#0F172A]">Keep Private</p>
                              <p className="text-[14px] text-[#475569]">Only you can open this file</p>
                            </div>
                          </motion.button>
                        </div>
                      </div>
                    )}

                    {sharedFolders.length > 0 && (
                      <div>
                        <label className="block text-[16px] font-semibold text-[#0F172A] mb-2">
                          Whose document is this? (Folder)
                        </label>
                        <div className="flex flex-wrap gap-2.5">
                          <motion.button
                            whileTap={{ scale: 0.96 }}
                            type="button"
                            onClick={() => setUploadFolderId("")}
                            className={`inline-flex items-center gap-2 min-h-11 px-4 py-2 rounded-xl border-2 text-[15px] font-semibold transition-colors ${
                              uploadFolderId === ""
                                ? "border-[#4F46E5] bg-[#EEF2FF] text-[#312E81]"
                                : "border-[#E2E8F0] bg-white text-[#475569]"
                            }`}
                          >
                            No Folder
                          </motion.button>
                          {sharedFolders.map((folder) => (
                            <motion.button
                              key={folder.id}
                              whileTap={{ scale: 0.96 }}
                              type="button"
                              onClick={() => setUploadFolderId(folder.id)}
                              className={`inline-flex items-center gap-2 min-h-11 px-4 py-2 rounded-xl border-2 text-[15px] font-semibold transition-colors ${
                                uploadFolderId === folder.id
                                  ? "border-[#4F46E5] bg-[#EEF2FF] text-[#312E81]"
                                  : "border-[#E2E8F0] bg-white text-[#0F172A]"
                              }`}
                            >
                              <Folder className="w-4 h-4 text-[#4F46E5]" />
                              {folder.name}
                            </motion.button>
                          ))}
                        </div>
                      </div>
                    )}

                    {!uploadingFileName && !uploadSuccessName && (
                      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#F1F5F9] p-1">
                        <button
                          type="button"
                          onClick={() => setUploadMode("FILES")}
                          className={`min-h-[42px] rounded-lg px-3 py-2 text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                            uploadMode === "FILES"
                              ? "bg-white text-[#0F172A] shadow-sm"
                              : "text-[#475569] hover:text-[#0F172A]"
                          }`}
                        >
                          <Upload className="w-4 h-4" />
                          <span>Upload Files</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setUploadMode("SCAN_PDF")}
                          className={`min-h-[42px] rounded-lg px-3 py-2 text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                            uploadMode === "SCAN_PDF"
                              ? "bg-white text-[#4F46E5] shadow-sm"
                              : "text-[#475569] hover:text-[#0F172A]"
                          }`}
                        >
                          <Camera className="w-4 h-4" />
                          <span>Scan / Img → PDF</span>
                        </button>
                      </div>
                    )}

                    <AnimatePresence mode="wait">
                      {uploadSuccessName ? (
                        <UploadSuccessCheck key="success" filename={uploadSuccessName} />
                      ) : uploadingFileName ? (
                        <motion.div
                          key="uploading"
                          initial={{ opacity: 0, scale: 0.96 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.96 }}
                          role="status"
                          aria-live="polite"
                          className="w-full overflow-hidden flex flex-col items-center justify-center gap-4 rounded-2xl border-2 border-[#4F46E5] bg-[#EEF2FF]/60 p-6 sm:p-10"
                        >
                          <Loader2 className="w-10 h-10 text-[#4F46E5] animate-spin shrink-0" />
                          <div className="w-full min-w-0 text-center">
                            {uploadBatch && uploadBatch.total > 1 && (
                              <p className="text-[13px] font-bold uppercase tracking-wide text-[#4F46E5] mb-1">
                                File {uploadBatch.current} of {uploadBatch.total}
                              </p>
                            )}
                            <p className="text-[17px] sm:text-[18px] font-semibold text-[#0F172A] [overflow-wrap:anywhere]">
                              Uploading &ldquo;{uploadingFileName}&rdquo;...
                            </p>
                            <p className="mt-1 text-[14px] sm:text-[15px] text-[#475569] tabular-nums">
                              {uploadPercent < 45
                                ? `Sending file (${uploadPercent}%)`
                                : uploadPercent < 100
                                ? `Encrypting & saving to vault (${uploadPercent}%)`
                                : "Completed (100%)"}
                            </p>
                          </div>
                          <div className="w-full max-w-md h-3.5 rounded-full bg-[#E2E8F0] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#4F46E5] transition-all duration-150 ease-out"
                              style={{ width: `${uploadPercent}%` }}
                            />
                          </div>
                        </motion.div>
                      ) : uploadMode === "SCAN_PDF" ? (
                        <Suspense
                          key="scan-pdf"
                          fallback={
                            <div className="py-10 flex items-center justify-center gap-2 text-[14px] text-[#475569]">
                              <Loader2 className="w-5 h-5 animate-spin text-[#4F46E5]" />
                              Loading Camera &amp; PDF Studio...
                            </div>
                          }
                        >
                          <ImageToPdfStudio
                            disabled={Boolean(uploadingFileName)}
                            onUploadPdf={(pdfFile) => processFilesUpload([pdfFile])}
                            onError={(msg) =>
                              addToast({ type: "error", title: "PDF Studio Error", message: msg })
                            }
                          />
                        </Suspense>
                      ) : pendingUploadFiles.length > 0 ? (
                        <motion.form
                          key="confirm-upload"
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          onSubmit={handleConfirmPendingUpload}
                          className="rounded-2xl border-2 border-[#4F46E5] bg-[#EEF2FF]/40 p-5 sm:p-7 flex flex-col gap-4"
                        >
                          {pendingUploadFiles.length === 1 ? (
                            <>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[16px] font-bold text-[#0F172A]">
                                  Confirm File &amp; Name
                                </span>
                                <span className="text-[13px] font-semibold text-[#475569]">
                                  {(pendingUploadFiles[0].size / 1024).toFixed(0)} KB
                                </span>
                              </div>
                              <div>
                                <label className="block text-[13px] font-semibold text-[#475569] mb-1.5">
                                  File name (you can rename before uploading)
                                </label>
                                <div className="flex items-stretch rounded-xl border-2 border-[#CBD5E1] focus-within:border-[#4F46E5] overflow-hidden bg-white">
                                  <input
                                    type="text"
                                    required
                                    value={pendingUploadName}
                                    onChange={(e) => setPendingUploadName(e.target.value)}
                                    placeholder="Enter document name"
                                    className="flex-1 min-w-0 h-[46px] px-3.5 text-[15px] focus:outline-none"
                                  />
                                  {splitFilename(pendingUploadFiles[0].name).ext && (
                                    <span
                                      aria-label="Locked file extension"
                                      className="inline-flex items-center px-3.5 bg-[#F1F5F9] border-l border-[#E2E8F0] text-[14px] font-semibold text-[#475569] select-none shrink-0"
                                    >
                                      {splitFilename(pendingUploadFiles[0].name).ext}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[17px] font-bold text-[#0F172A]">
                                  {pendingUploadFiles.length} files selected
                                </span>
                                <span className="text-[13px] font-semibold text-[#475569]">
                                  {(
                                    pendingUploadFiles.reduce((sum, f) => sum + f.size, 0) /
                                    (1024 * 1024)
                                  ).toFixed(1)}{" "}
                                  MB total
                                </span>
                              </div>
                              <div
                                className={`rounded-xl bg-white border border-[#E2E8F0] p-3 space-y-1.5 ${
                                  showAllPendingFiles ? "max-h-[260px] overflow-y-auto" : ""
                                }`}
                              >
                                {(showAllPendingFiles
                                  ? pendingUploadFiles
                                  : pendingUploadFiles.slice(0, 5)
                                ).map((f, idx) => (
                                  <p
                                    key={`${f.name}-${idx}`}
                                    className="text-[13px] leading-snug text-[#334155] truncate"
                                  >
                                    {idx + 1}. {f.name}
                                  </p>
                                ))}
                                {pendingUploadFiles.length > 5 && (
                                  <button
                                    type="button"
                                    onClick={() => setShowAllPendingFiles((prev) => !prev)}
                                    className="pt-1 text-[13px] font-semibold text-[#4F46E5] hover:underline"
                                  >
                                    {showAllPendingFiles
                                      ? "Show less"
                                      : `Show more (${pendingUploadFiles.length - 5} more)`}
                                  </button>
                                )}
                              </div>
                            </>
                          )}

                          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                            <button
                              type="button"
                              onClick={handleCancelPendingUpload}
                              className="h-[44px] px-4 rounded-xl border border-[#CBD5E1] bg-white text-[14px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={
                                pendingUploadFiles.length === 1 && !pendingUploadName.trim()
                              }
                              className="h-[44px] px-5 rounded-xl bg-[#4F46E5] text-[15px] font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60 inline-flex items-center gap-2"
                            >
                              <Upload className="w-4 h-4" />
                              {pendingUploadFiles.length === 1
                                ? "Upload File"
                                : `Upload ${pendingUploadFiles.length} Files`}
                            </button>
                          </div>
                        </motion.form>
                      ) : (
                        <motion.label
                          key="dropzone"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1, scale: isDragging ? 1.01 : 1 }}
                          exit={{ opacity: 0 }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setIsDragging(true);
                          }}
                          onDragLeave={() => setIsDragging(false)}
                          onDrop={handleDrop}
                          className={`flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-10 cursor-pointer transition-colors ${
                            isDragging
                              ? "border-[#4F46E5] bg-[#EEF2FF]"
                              : "border-[#4F46E5] bg-[#EEF2FF]/40 hover:bg-[#EEF2FF]/70"
                          }`}
                        >
                          <Upload className="w-10 h-10 text-[#4F46E5]" />
                          <span className="text-[18px] font-semibold text-[#0F172A] text-center">
                            Tap or drag &amp; drop one or more PDF, PNG, JPEG, or WebP files
                          </span>
                          <span className="text-[14px] text-[#475569]">Maximum size: 25 MB per file</span>
                          <input
                            type="file"
                            multiple
                            accept=".pdf,image/png,image/jpeg,image/webp"
                            onChange={handleFileInputChange}
                            className="hidden"
                          />
                        </motion.label>
                      )}
                    </AnimatePresence>
                  </section>
                )}

                {/* Categories + Documents */}
                {navView !== "UPLOAD" && (
                  <>

                    {navView !== "OFFLINE" && sharedFolders.length > 0 && (
                      <section className="flex flex-col gap-[6px]">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="text-[15px] sm:text-[18px] font-bold text-[#0F172A]">
                            Folders
                          </h2>
                          {selectedFolderId && (
                            <button
                              type="button"
                              onClick={() => setSelectedFolderId("")}
                              className="text-[13px] font-semibold text-[#4F46E5] hover:underline"
                            >
                              Show All
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-[8px] overflow-x-auto pb-1">
                          <motion.button
                            whileTap={{ scale: 0.96 }}
                            type="button"
                            onClick={() => setSelectedFolderId("")}
                            className={`inline-flex items-center gap-1.5 h-[36px] px-[12px] rounded-lg border text-[14px] font-semibold shrink-0 transition-colors ${
                              selectedFolderId === ""
                                ? "border-[#4F46E5] bg-[#4F46E5] text-white"
                                : "border-[#CBD5E1] bg-white text-[#0F172A] hover:border-[#4F46E5]"
                            }`}
                          >
                            All
                          </motion.button>
                          {sharedFolders.map((folder) => {
                            const active = selectedFolderId === folder.id;
                            const count = documents.filter(
                              (d) =>
                                d.folder_id === folder.id &&
                                (navView === "FAMILY_SHARED"
                                  ? d.visibility === "FAMILY_SHARED"
                                  : d.visibility === "PRIVATE")
                            ).length;
                            return (
                              <motion.button
                                key={folder.id}
                                whileTap={{ scale: 0.96 }}
                                type="button"
                                onClick={() => setSelectedFolderId(active ? "" : folder.id)}
                                className={`inline-flex items-center gap-1.5 h-[36px] px-[12px] rounded-lg border text-[14px] font-semibold shrink-0 transition-colors ${
                                  active
                                    ? "border-[#4F46E5] bg-[#4F46E5] text-white"
                                    : "border-[#CBD5E1] bg-white text-[#0F172A] hover:border-[#4F46E5]"
                                }`}
                              >
                                <Folder className="w-[14px] h-[14px] shrink-0" />
                                <span>{folder.name}</span>
                                <span
                                  className={`px-[6px] py-[1px] rounded-full text-[11px] font-bold ${
                                    active
                                      ? "bg-white text-[#4F46E5]"
                                      : "bg-[#EEF2FF] text-[#4F46E5]"
                                  }`}
                                >
                                  {count}
                                </span>
                              </motion.button>
                            );
                          })}
                        </div>
                      </section>
                    )}

                    <section className="flex flex-col gap-[8px] min-w-0 w-full">
                      <h2 className="text-[16px] sm:text-[19px] font-bold text-[#0F172A]">
                        Documents ({displayedDocs.length})
                      </h2>

                      {loading ? (
                        <VaultSkeleton />
                      ) : displayedDocs.length === 0 ? (
                        <motion.div
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          className="text-center py-12 bg-white rounded-2xl border-2 border-[#E2E8F0] text-[16px] text-[#475569]"
                        >
                          No documents found here yet.
                        </motion.div>
                      ) : (
                        <div className="flex flex-col gap-[10px] min-w-0 w-full">
                          <AnimatePresence initial={false}>
                            {displayedDocs.map((doc) => {
                              const isDeleting = deletingId === doc.id;
                              const isOpening = openingId === doc.id;
                              const isDownloading = downloadingId === doc.id;
                              const isSharing = sharingId === doc.id;
                              const isSavingOffline = savingOfflineId === doc.id;
                              const menuOpen = openMenuDocId === doc.id;

                              return (
                                <motion.div
                                  key={doc.id}
                                  layout
                                  initial={{ opacity: 0, y: 10 }}
                                  animate={{ opacity: isDeleting ? 0.5 : 1, y: 0 }}
                                  exit={{ opacity: 0, x: -32, height: 0, marginBottom: 0, paddingTop: 0, paddingBottom: 0 }}
                                  transition={{ duration: 0.2 }}
                                  className={`w-full relative flex items-center justify-between gap-[10px] bg-white p-[12px] sm:p-4 rounded-xl border border-[#CBD5E1] shadow-sm ${
                                    menuOpen ? "z-30" : "z-0"
                                  }`}
                                >
                                  <button
                                    type="button"
                                    disabled={isOpening || isDeleting}
                                    onClick={() => handleOpenDocument(doc)}
                                    className="flex items-center gap-[10px] min-w-0 flex-1 overflow-hidden text-left disabled:opacity-60"
                                  >
                                    <DocumentThumbnail
                                      doc={doc}
                                      isOpening={isOpening}
                                      getToken={getToken}
                                      online={online}
                                    />
                                    <div className="min-w-0 flex-1">
                                      <p className="text-[15px] sm:text-[16px] font-semibold text-[#0F172A] truncate leading-snug">
                                        {doc.original_filename}
                                      </p>
                                      <div className="flex flex-wrap items-center gap-x-[8px] gap-y-[2px] text-[12px] text-[#475569] mt-[2px]">
                                        {doc.folder_id && folderNameById[doc.folder_id] && (
                                          <span className="inline-flex items-center gap-1 rounded-md bg-[#EEF2FF] px-[6px] py-[1px] text-[11px] font-semibold text-[#312E81]">
                                            <Folder className="w-[11px] h-[11px]" />
                                            {folderNameById[doc.folder_id]}
                                          </span>
                                        )}
                                        <span>{(doc.file_size / 1024).toFixed(0)} KB</span>
                                        {offlineIds.has(doc.id) && (
                                          <span className="text-[#15803D] font-semibold">
                                            • Offline
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </button>

                                  <div className="relative shrink-0">
                                    <button
                                      type="button"
                                      aria-label={`More actions for ${doc.original_filename}`}
                                      aria-expanded={menuOpen}
                                      onClick={() =>
                                        setOpenMenuDocId(menuOpen ? null : doc.id)
                                      }
                                      className="inline-flex items-center justify-center w-[40px] h-[40px] rounded-lg text-[#334155] hover:bg-[#F1F5F9] active:bg-[#E2E8F0]"
                                    >
                                      {isDownloading || isSharing || isSavingOffline || isDeleting ? (
                                        <Loader2 className="w-[20px] h-[20px] animate-spin text-[#4F46E5]" />
                                      ) : (
                                        <MoreVertical className="w-[20px] h-[20px]" />
                                      )}
                                    </button>

                                    {menuOpen && (
                                      <div
                                        role="menu"
                                        className="absolute right-0 top-[44px] w-[205px] rounded-xl bg-white border border-[#CBD5E1] shadow-xl py-[4px] z-40"
                                      >
                                        <button
                                          type="button"
                                          role="menuitem"
                                          disabled={isDownloading || isDeleting}
                                          onClick={() => {
                                            setOpenMenuDocId(null);
                                            handleDownloadDocument(doc);
                                          }}
                                          className="w-full px-[14px] py-[10px] text-left text-[15px] font-medium text-[#0F172A] hover:bg-[#F1F5F9] flex items-center gap-[10px]"
                                        >
                                          <Download className="w-[18px] h-[18px] text-[#4F46E5]" />
                                          Download
                                        </button>

                                        {online && navView !== "OFFLINE" && (
                                          <button
                                            type="button"
                                            role="menuitem"
                                            disabled={isDeleting}
                                            onClick={() => {
                                              setOpenMenuDocId(null);
                                              openRenameModal(doc);
                                            }}
                                            className="w-full px-[14px] py-[10px] text-left text-[15px] font-medium text-[#0F172A] hover:bg-[#F1F5F9] flex items-center gap-[10px]"
                                          >
                                            <Pencil className="w-[18px] h-[18px] text-[#475569]" />
                                            Rename
                                          </button>
                                        )}

                                        {online && navView !== "OFFLINE" && isOwner && (
                                          <button
                                            type="button"
                                            role="menuitem"
                                            disabled={isDeleting}
                                            onClick={() => {
                                              setOpenMenuDocId(null);
                                              openMoveFolderModal(doc);
                                            }}
                                            className="w-full px-[14px] py-[10px] text-left text-[15px] font-medium text-[#0F172A] hover:bg-[#F1F5F9] flex items-center gap-[10px]"
                                          >
                                            <Folder className="w-[18px] h-[18px] text-[#4F46E5]" />
                                            Move to Folder
                                          </button>
                                        )}

                                        <button
                                          type="button"
                                          role="menuitem"
                                          disabled={isSharing || isDeleting}
                                          onClick={() => {
                                            setOpenMenuDocId(null);
                                            handleShareDocument(doc);
                                          }}
                                          className="w-full px-[14px] py-[10px] text-left text-[15px] font-medium text-emerald-800 hover:bg-emerald-50 flex items-center gap-[10px]"
                                        >
                                          <Share2 className="w-[18px] h-[18px] text-emerald-700" />
                                          Share (WhatsApp)
                                        </button>

                                        {online && !offlineIds.has(doc.id) && (
                                          <button
                                            type="button"
                                            role="menuitem"
                                            disabled={isSavingOffline || isDeleting}
                                            onClick={() => {
                                              setOpenMenuDocId(null);
                                              handleSaveOffline(doc);
                                            }}
                                            className="w-full px-[14px] py-[10px] text-left text-[15px] font-medium text-[#0F172A] hover:bg-[#F1F5F9] flex items-center gap-[10px]"
                                          >
                                            <HardDriveDownload className="w-[18px] h-[18px] text-[#4F46E5]" />
                                            Save Offline
                                          </button>
                                        )}

                                        {offlineIds.has(doc.id) && (
                                          <button
                                            type="button"
                                            role="menuitem"
                                            disabled={isDeleting}
                                            onClick={() => {
                                              setOpenMenuDocId(null);
                                              handleRemoveOffline(doc);
                                            }}
                                            className="w-full px-[14px] py-[10px] text-left text-[15px] font-medium text-[#78350F] hover:bg-[#FEF3C7] flex items-center gap-[10px]"
                                          >
                                            <CloudOff className="w-[18px] h-[18px] text-[#B45309]" />
                                            Remove Offline
                                          </button>
                                        )}

                                        {online && navView !== "OFFLINE" && (
                                          <button
                                            type="button"
                                            role="menuitem"
                                            disabled={isDeleting}
                                            onClick={() => {
                                              setOpenMenuDocId(null);
                                              setDocToDelete(doc);
                                            }}
                                            className="w-full px-[14px] py-[10px] text-left text-[15px] font-medium text-[#B91C1C] hover:bg-[#FEE2E2] flex items-center gap-[10px] border-t border-[#E2E8F0]"
                                          >
                                            <Trash2 className="w-[18px] h-[18px] text-[#B91C1C]" />
                                            Delete
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </motion.div>
                              );
                            })}
                          </AnimatePresence>
                        </div>
                      )}
                    </section>
                  </>
                )}

                </motion.div>
            )}
          </Show>
        </div>
      </main>

      {/* Click-outside backdrop for 3-dot document menu */}
      {openMenuDocId && (
        <div
          className="fixed inset-0 z-20"
          onClick={() => setOpenMenuDocId(null)}
        />
      )}

      {/* Delete Confirmation Modal */}
      <Suspense fallback={null}>
        <DeleteConfirmModal
          doc={docToDelete}
          onCancel={() => setDocToDelete(null)}
          onConfirm={handleConfirmDelete}
        />
      </Suspense>

      {/* Rename Document Modal */}
      <AnimatePresence>
        {docToRename && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => !renaming && setDocToRename(null)}
          >
            <motion.form
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleRenameDocument}
              className="w-full max-w-md rounded-2xl bg-white border border-[#E2E8F0] p-5 shadow-2xl"
            >
              <h2 className="text-[18px] font-bold text-[#0F172A]">Rename Document</h2>
              <p className="mt-1 text-[13px] text-[#475569]">
                Enter a clear name so family members can find it easily.
              </p>
              <div className="mt-4 flex items-stretch rounded-xl border-2 border-[#CBD5E1] focus-within:border-[#4F46E5] overflow-hidden bg-white">
                <input
                  type="text"
                  required
                  autoFocus
                  value={renameInput}
                  onChange={(e) => setRenameInput(e.target.value)}
                  placeholder="e.g., Father Aadhaar Card"
                  className="flex-1 min-w-0 h-[46px] px-3.5 text-[15px] focus:outline-none"
                />
                {splitFilename(docToRename.original_filename).ext && (
                  <span
                    aria-label="Locked file extension"
                    className="inline-flex items-center px-3.5 bg-[#F1F5F9] border-l border-[#E2E8F0] text-[14px] font-semibold text-[#475569] select-none shrink-0"
                  >
                    {splitFilename(docToRename.original_filename).ext}
                  </span>
                )}
              </div>
              <div className="mt-4 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={renaming}
                  onClick={() => setDocToRename(null)}
                  className="h-[42px] px-4 rounded-xl border border-[#CBD5E1] text-[14px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={renaming || !renameInput.trim()}
                  className="h-[42px] px-5 rounded-xl bg-[#4F46E5] text-[14px] font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60 inline-flex items-center gap-2"
                >
                  {renaming && <Loader2 className="w-4 h-4 animate-spin" />}
                  {renaming ? "Saving..." : "Save Name"}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Move to Folder Modal (Owner / Admin Only) */}
      <AnimatePresence>
        {docToMoveFolder && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => !movingFolder && setDocToMoveFolder(null)}
          >
            <motion.form
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleMoveFolder}
              className="w-full max-w-md rounded-2xl bg-white border border-[#E2E8F0] p-5 shadow-2xl"
            >
              <h2 className="text-[18px] font-bold text-[#0F172A]">Add / Move to Folder</h2>
              <p className="mt-1 text-[13px] text-[#475569] truncate">
                {docToMoveFolder.original_filename}
              </p>
              <div className="mt-4 flex flex-wrap gap-2 max-h-[240px] overflow-y-auto">
                <button
                  type="button"
                  onClick={() => setMoveFolderId("")}
                  className={`px-3.5 py-2 rounded-xl border text-[14px] font-semibold transition-colors ${
                    moveFolderId === ""
                      ? "border-[#4F46E5] bg-[#4F46E5] text-white"
                      : "border-[#CBD5E1] bg-white text-[#0F172A] hover:border-[#4F46E5]"
                  }`}
                >
                  No Folder
                </button>
                {folders
                  .filter((f) => f.visibility === docToMoveFolder.visibility)
                  .map((f) => {
                    const selected = moveFolderId === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setMoveFolderId(f.id)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-[14px] font-semibold transition-colors ${
                          selected
                            ? "border-[#4F46E5] bg-[#4F46E5] text-white"
                            : "border-[#CBD5E1] bg-white text-[#0F172A] hover:border-[#4F46E5]"
                        }`}
                      >
                        <Folder className="w-4 h-4 shrink-0" />
                        {f.name}
                      </button>
                    );
                  })}
              </div>
              <div className="mt-5 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={movingFolder}
                  onClick={() => setDocToMoveFolder(null)}
                  className="h-[42px] px-4 rounded-xl border border-[#CBD5E1] text-[14px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={movingFolder}
                  className="h-[42px] px-5 rounded-xl bg-[#4F46E5] text-[14px] font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60 inline-flex items-center gap-2"
                >
                  {movingFolder && <Loader2 className="w-4 h-4 animate-spin" />}
                  {movingFolder ? "Saving..." : "Save Folder"}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Bottom Navigation (Compact Tactile Buttons with Safe-Area Padding) */}
      <Show when="signed-in">
        <nav
          aria-label="Mobile navigation"
          className={`lg:hidden fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur-md border-t border-[#E2E8F0] grid ${
            canUsePrivate ? "grid-cols-4" : "grid-cols-3"
          } gap-[4px] px-[8px] pt-[5px] pb-[max(5px,env(safe-area-inset-bottom))] z-30 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]`}
        >
          {[
            ...(canUsePrivate ? [{ id: "MY_DOCS", label: "My Docs", icon: FolderOpen }] : []),
            { id: "FAMILY_SHARED", label: "Family", icon: Users },
            { id: "UPLOAD", label: "Upload", icon: Upload },
            { id: "OFFLINE", label: `Offline (${offlineDocs.length})`, icon: HardDriveDownload },
          ].map((item) => {
            const Icon = item.icon;
            const active = navView === item.id;
            return (
              <motion.button
                key={item.id}
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => setNavView(item.id)}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center justify-center h-[44px] rounded-lg px-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? "bg-[#EEF2FF] text-[#4F46E5]"
                    : "text-[#475569] hover:bg-[#F1F5F9]"
                }`}
              >
                <Icon className="w-[18px] h-[18px] mb-[2px] shrink-0" />
                <span className="truncate max-w-full leading-none">{item.label}</span>
              </motion.button>
            );
          })}
        </nav>
      </Show>
    </div>
  );
}
