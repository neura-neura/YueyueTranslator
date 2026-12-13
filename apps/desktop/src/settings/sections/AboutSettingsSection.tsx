import { useTranslation } from "react-i18next";

export function AboutSettingsSection({ version }: { version?: string }) {
  const { t } = useTranslation();

  return (
    <div className="settings-section settings-section-active about-section" id="settings-panel-about" role="tabpanel" aria-labelledby="settings-tab-about">
      <section className="system-settings-group about-brand" aria-labelledby="about-product-name">
        <img src="/logos/yueyue-wordmark.png" alt="" />
        <h2 id="about-product-name">月月Translator <small>(Formerly Yueyue Translator)</small></h2>
        {version && <span>{t("settings.about.version", { version })}</span>}
        <p className="about-description">{t("settings.about.description")}</p>
        <p className="about-credit">{t("settings.about.credit")}</p>
      </section>
    </div>
  );
}
