import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Loader2,
  Search,
} from "lucide-react";
import { useState } from "react";
import { SafeExternalLink } from "@/client/components/SafeExternalLink";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/client/components/ui/alert";
import { Button } from "@/client/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/client/components/ui/collapsible";
import { Input } from "@/client/components/ui/input";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/client/components/ui/tabs";
import { t } from "@/shared/i18n";

export const BING_WEBMASTER_URL = "https://www.bing.com/webmasters";
const BING_DOCS_URL =
  "https://learn.microsoft.com/en-us/bingwebmaster/getting-access";

function BingGuideCollapsible() {
  const [open, setOpen] = useState(false);
  const steps = [
    <>
      {t("bing.step1")}{" "}
      <SafeExternalLink
        url={BING_WEBMASTER_URL}
        label="Bing Webmaster Tools"
        className="inline-flex items-center gap-1 underline underline-offset-2"
      />
    </>,
    t("bing.step2"),
    t("bing.step3"),
    t("bing.step4"),
    t("bing.step5"),
  ];

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="rounded-lg border border-border/80 bg-muted/25 px-3 py-2"
    >
      <CollapsibleTrigger
        render={
          <button
            type="button"
            className="flex w-full items-center justify-between gap-2 py-1 text-left text-sm font-medium transition-colors hover:text-primary"
          />
        }
      >
        <span>{t("bing.howToTitle")}</span>
        <ChevronDown
          className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-2.5 pt-2.5 text-xs sm:text-sm animate-in fade-in-0 slide-in-from-top-1 duration-150">
        <ol className="space-y-2">
          {steps.map((step, index) => (
            <li key={index} className="flex items-start gap-2.5">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
                {index + 1}
              </span>
              <span className="leading-relaxed">{step}</span>
            </li>
          ))}
        </ol>
        <p className="border-t border-border/60 pt-1 text-xs text-muted-foreground">
          {t("bing.keyIsPerUser")}{" "}
          <SafeExternalLink
            url={BING_DOCS_URL}
            label={t("freeSources.microsoftDocs")}
            className="inline-flex items-center gap-1 underline underline-offset-2"
          />
        </p>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function BingWebmasterOnboarding(props: {
  canStoreKey: boolean;
  apiKey: string;
  onApiKeyChange: (next: string) => void;
  sites: { url: string }[] | null;
  selectedSite: string;
  onSelectSite: (url: string) => void;
  manualSite: string;
  onManualSiteChange: (next: string) => void;
  ipBlocked: boolean;
  isListingSites: boolean;
  isSavingSite: boolean;
  isSavingManual: boolean;
  onListSites: () => void;
  onSaveSite: () => void;
  onSaveManual: (skipVerification: boolean) => void;
}) {
  const [showApiKey, setShowApiKey] = useState(false);
  const [mode, setMode] = useState<"auto" | "manual">("auto");
  const hasApiKey = Boolean(props.apiKey.trim());

  return (
    <div className="space-y-4">
      <BingGuideCollapsible />

      {!props.canStoreKey ? (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" />
          <AlertTitle>Không thể lưu API key</AlertTitle>
          <AlertDescription>{t("bing.cannotStoreKey")}</AlertDescription>
        </Alert>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor="bing-api-key" className="font-medium">
          {t("freeSources.bingApiKey")}
        </label>
        <div className="relative">
          <Input
            id="bing-api-key"
            type={showApiKey ? "text" : "password"}
            autoComplete="off"
            className="pr-10 font-mono text-xs sm:text-sm"
            value={props.apiKey}
            onChange={(event) => props.onApiKeyChange(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                mode === "auto" &&
                hasApiKey &&
                props.canStoreKey &&
                !props.isListingSites
              ) {
                event.preventDefault();
                props.onListSites();
              }
            }}
            placeholder={t("freeSources.bingApiKeyPlaceholder")}
          />
          <button
            type="button"
            onClick={() => setShowApiKey((prev) => !prev)}
            aria-label={showApiKey ? "Ẩn API key" : "Hiện API key"}
            className="absolute inset-y-0 right-2 flex items-center text-muted-foreground transition-colors hover:text-foreground"
          >
            {showApiKey ? (
              <EyeOff className="size-4" />
            ) : (
              <Eye className="size-4" />
            )}
          </button>
        </div>
      </div>

      <Tabs
        value={mode}
        onValueChange={(value: unknown) => {
          if (value === "auto" || value === "manual") setMode(value);
        }}
      >
        <TabsList>
          <TabsTrigger value="auto">Tự động tìm site</TabsTrigger>
          <TabsTrigger value="manual">Nhập URL thủ công</TabsTrigger>
        </TabsList>

        <TabsContent value="auto" className="space-y-3 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={props.onListSites}
            disabled={!hasApiKey || props.isListingSites || !props.canStoreKey}
          >
            {props.isListingSites ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Search className="size-3.5" />
            )}
            {props.isListingSites
              ? t("onboarding.checking")
              : t("freeSources.listVerifiedSites")}
          </Button>

          {props.sites && props.sites.length > 0 ? (
            <div className="space-y-2.5 animate-in fade-in-0 slide-in-from-bottom-1 duration-200">
              <p className="text-xs font-medium text-muted-foreground">
                {t("freeSources.verifiedSite")} ({props.sites.length})
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {props.sites.map((site) => {
                  const selected = props.selectedSite === site.url;
                  return (
                    <button
                      key={site.url}
                      type="button"
                      onClick={() => props.onSelectSite(site.url)}
                      className={`flex items-center justify-between gap-2 rounded-lg border p-2.5 text-left text-xs transition-all duration-150 ${
                        selected
                          ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                          : "border-border hover:border-primary/40 hover:bg-muted/40"
                      }`}
                    >
                      <span className="truncate font-mono">{site.url}</span>
                      {selected ? (
                        <CheckCircle2 className="size-4 shrink-0 text-primary" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
              <Button
                type="button"
                onClick={props.onSaveSite}
                disabled={!props.selectedSite || props.isSavingSite}
              >
                {props.isSavingSite ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : null}
                {props.isSavingSite
                  ? t("common.saving")
                  : t("freeSources.saveBing")}
              </Button>
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value="manual" className="space-y-3 pt-2">
          <p className="text-xs text-muted-foreground">
            {t("freeSources.bingManualHint")}
          </p>
          <Input
            id="bing-manual-site"
            autoComplete="off"
            value={props.manualSite}
            onChange={(event) => props.onManualSiteChange(event.target.value)}
            placeholder={t("freeSources.bingManualPlaceholder")}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => props.onSaveManual(false)}
            disabled={
              !hasApiKey ||
              !props.manualSite.trim() ||
              props.isSavingManual ||
              !props.canStoreKey
            }
          >
            {props.isSavingManual ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : null}
            {props.isSavingManual
              ? t("onboarding.checking")
              : t("freeSources.bingManualSave")}
          </Button>

          {props.ipBlocked ? (
            <Alert
              variant="warning"
              className="animate-in fade-in-0 slide-in-from-top-1 duration-200"
            >
              <AlertTriangle className="size-4" />
              <AlertTitle>Bing đang giới hạn IP máy chủ</AlertTitle>
              <AlertDescription className="space-y-2">
                <p>{t("freeSources.bingSaveUnverifiedHint")}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => props.onSaveManual(true)}
                  disabled={
                    !hasApiKey ||
                    !props.manualSite.trim() ||
                    props.isSavingManual
                  }
                >
                  {t("freeSources.bingSaveUnverified")}
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}
