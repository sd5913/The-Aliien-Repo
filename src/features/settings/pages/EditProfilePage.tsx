import { useEffect, useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useLocale } from "../../../i18n/LocaleProvider";
import { PageShell } from "../../../components/layout/PageShell";
import { AppIcon } from "../../../components/ui/AppIcon";
import { useAccount } from "../../auth/components/AccountProvider";
import { supabase } from "../../../lib/supabase/client";
import { saveProfile } from "../services/profiles";
import { displayAvatar, loadProfileDraft } from "../utils/profile";
import { AvatarCropDialog } from "../components/AvatarCropDialog";

function limitNickname(value: string) {
  return Array.from(value).slice(0, 20).join("");
}

export function EditProfilePage() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, loading: accountLoading } = useAccount();
  // Opening the editor from the settings page must return there, not to the profile page.
  const fromSettings = new URLSearchParams(location.search).get("from") === "settings";
  const exitTo = fromSettings ? "/settings/preferences" : "/settings";
  const [nickname, setNickname] = useState("");
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [loadedUserId, setLoadedUserId] = useState("");
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const avatarButtonRef = useRef<HTMLButtonElement>(null);
  const profileReady = Boolean(user && loadedUserId === user.id);

  useEffect(() => {
    if (!accountLoading && !user) {
      navigate(`/auth?returnTo=${encodeURIComponent(`/edit-profile${location.search}`)}`, { replace: true });
      return;
    }
    if (!user || loadedUserId === user.id) return;
    let active = true;
    void loadProfileDraft(user).then((draft) => {
      if (!active) return;
      setNickname(limitNickname(draft.nickname));
      setBio(draft.bio);
      setAvatar(draft.avatar);
      setLoadedUserId(user.id);
    });
    return () => { active = false; };
  }, [user, accountLoading, navigate, location.search, loadedUserId]);

  const chooseAvatar = (file: File) => {
    setFeedback("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setFeedback(t("image.format"));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFeedback(t("profile.avatarTooLarge"));
      return;
    }
    setAvatarFile(file);
  };

  const closeCrop = () => {
    setAvatarFile(null);
    avatarButtonRef.current?.focus();
  };

  const uploadAvatar = async (image: Blob) => {
    if (!user) throw new Error(t("profile.avatarAccountRequired"));
    const path = `${user.id}/${crypto.randomUUID()}.png`;
    const bucket = supabase.storage.from("poll-images");
    const { error } = await bucket.upload(path, image, { upsert: false, contentType: image.type });
    if (error) throw error;
    setAvatar(bucket.getPublicUrl(path).data.publicUrl);
    closeCrop();
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (avatarFile || saving || !profileReady) return;
    const cleanNickname = nickname.trim();
    if (Array.from(cleanNickname).length < 2) {
      setFeedback(t("profile.nicknameRequired"));
      return;
    }
    if (Array.from(cleanNickname).length > 20) {
      setFeedback(t("profile.nicknameTooLong", { count: 20 }));
      return;
    }
    setSaving(true);
    setFeedback("");
    try {
      if (!user) {
        navigate("/auth?returnTo=%2Fedit-profile", { replace: true });
        return;
      }
      const avatarValue = avatar.trim();
      const bioValue = bio.trim();
      // Account metadata is the display source, so it is written first and is authoritative.
      const { error } = await supabase.auth.updateUser({
        data: { nickname: cleanNickname, avatar: displayAvatar(avatarValue), bio: bioValue },
      });
      if (error) throw error;
      // The profiles table is a mirror only; a missing table must not block the save.
      await saveProfile({
        id: user.id,
        nickname: cleanNickname,
        avatar_url: avatarValue || null,
        bio: bioValue || null,
      }).catch((mirrorError) => {
        console.warn("BothPls: could not mirror the profile into the profiles table.", mirrorError);
        return false;
      });
      navigate(exitTo, { replace: true });
    } catch (error) {
      console.error("BothPls: could not save profile.", error);
      setFeedback(t("settings.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageShell className="settings-shell" title={t("profile.edit")} showHeaderTitle backTo={exitTo} showNavigation={false}>
      <form className="settings-card profile-form" onSubmit={submit}>
        <label className="field-label">{t("guest.avatar")}</label>
        <div className="avatar-picker-row">
          <button
            ref={avatarButtonRef}
            type="button"
            className="avatar-edit-button"
            onClick={() => avatarInputRef.current?.click()}
            disabled={saving || !profileReady}
            aria-label={t("profile.changeAvatar")}
          >
            {avatar.startsWith("http") ? (
              <img className="profile-avatar" src={avatar} alt="" />
            ) : (
              <span className="profile-avatar" aria-hidden="true">{displayAvatar(avatar)}</span>
            )}
            <span className="avatar-edit-badge" aria-hidden="true"><AppIcon name="camera" size={14} /></span>
          </button>
          <div className="avatar-picker-copy">
            <span>{t("profile.avatarFormats")}</span>
          </div>
          <input
            ref={avatarInputRef}
            id="edit-profile-avatar"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) chooseAvatar(file);
              event.target.value = "";
            }}
          />
        </div>
        <label className="field-label" htmlFor="edit-profile-nickname">{t("common.nickname")} <span className="optional">{t("profile.required")}</span></label>
        <input
          id="edit-profile-nickname"
          className="text-input"
          value={nickname}
          required
          placeholder={t("profile.nicknameHint")}
          onChange={(event) => setNickname(limitNickname(event.target.value))}
        />
        <label className="field-label" htmlFor="edit-profile-bio">{t("profile.bio")} <span className="optional">{t("common.optional")}</span></label>
        <textarea
          id="edit-profile-bio"
          className="text-input profile-bio-input"
          value={bio}
          placeholder={t("profile.bioHint")}
          onChange={(event) => setBio(event.target.value)}
        />
        {feedback && <p className="settings-feedback" role="alert">{feedback}</p>}
        <button className="purple-button button-full" type="submit" disabled={saving || Boolean(avatarFile) || !profileReady}>
          {saving ? t("common.saving") : t("profile.save")}
        </button>
      </form>
      {avatarFile && profileReady && <AvatarCropDialog file={avatarFile} onCancel={closeCrop} onApply={uploadAvatar} />}
    </PageShell>
  );
}
