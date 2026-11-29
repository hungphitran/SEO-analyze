import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, RefreshCw, Unplug } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { CardShell } from "@/client/components/CardShell";
import { QueryError } from "@/client/components/QueryState";
import { SafeExternalLink } from "@/client/components/SafeExternalLink";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/client/components/ui/alert-dialog";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Skeleton } from "@/client/components/ui/skeleton";
import { BingDetailPanel } from "@/client/features/integrations/BingDetailPanel";
import {
  BING_WEBMASTER_URL,
  BingWebmasterOnboarding,
} from "@/client/features/integrations/BingWebmasterOnboarding";
import { localizeFreeSourceMessage } from "@/client/features/integrations/freeSourceMessages";
import {
  getErrorCode,
  getStandardErrorMessage,
} from "@/client/lib/error-messages";
import {
  disconnectBingWebmasterFn,
  getFreeSourcesStatusFn,
  listBingWebmasterSitesFn,
  refreshOwnedSiteSourcesFn,
  saveBingWebmasterConnectionFn,
} from "@/serverFunctions/free-sources";
import type { FreeSourcesStatus } from "@/shared/free-sources-mode";
import { t } from "@/shared/i18n";

function BingBrandIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4 text-teal-600 dark:text-teal-400"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5 3.5v14.2l4.2 2.4 9.8-5.6V10l-7.2-2.6L9.4 6V3.5L5 3.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M9.4 13.8 18.6 10"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function BingCardSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-20 w-full rounded-xl" />
      <div className="flex gap-2">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-8 w-28" />
      </div>
    </div>
  );
}

function BingConnectedBanner(props: {
  siteUrl: string;
  snapshotMessage: string | null;
  isSyncing: boolean;
  isDisconnecting: boolean;
  onSync: () => void;
  onDisconnect: () => void;
}) {
  const [copiedUrl, setCopiedUrl] = useState(false);

  const handleCopySiteUrl = async () => {
    try {
      await navigator.clipboard.writeText(props.siteUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      toast.error("Không thể sao chép URL.");
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-muted/30 p-3.5 transition-colors hover:bg-muted/45 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-medium text-foreground sm:text-sm">
            {props.siteUrl}
          </span>
          {props.siteUrl ? (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              className="h-6 px-1.5 text-muted-foreground hover:text-foreground"
              onClick={() => void handleCopySiteUrl()}
              aria-label="Sao chép URL Bing site"
            >
              {copiedUrl ? (
                <Check className="size-3.5 scale-110 text-emerald-500 transition-transform duration-150" />
              ) : (
                <Copy className="size-3.5" />
              )}
              <span className="text-[11px]">
                {copiedUrl ? "Đã chép" : "Chép URL"}
              </span>
            </Button>
          ) : null}
          <SafeExternalLink
            url={BING_WEBMASTER_URL}
            label="Mở Bing Webmaster"
            className="text-xs text-primary underline-offset-2 hover:underline"
          />
        </div>
        {props.snapshotMessage ? (
          <p className="text-xs text-muted-foreground">
            {localizeFreeSourceMessage(props.snapshotMessage)}
          </p>
        ) : null}
        <p className="text-xs text-muted-foreground">{t("bing.refreshHint")}</p>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={props.onSync}
          disabled={props.isSyncing}
        >
          <RefreshCw
            className={`size-3.5 ${props.isSyncing ? "animate-spin" : ""}`}
          />
          {props.isSyncing ? "Đang đồng bộ..." : "Đồng bộ Bing"}
        </Button>

        <AlertDialog>
          <AlertDialogTrigger
            render={
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                disabled={props.isDisconnecting}
              />
            }
          >
            <Unplug className="size-3.5" />
            {t("freeSources.disconnectBing")}
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Ngắt kết nối Bing Webmaster?</AlertDialogTitle>
              <AlertDialogDescription>
                API key được mã hóa của dự án sẽ bị xóa khỏi hệ thống. Dữ liệu
                lịch sử đã đồng bộ vẫn được giữ lại.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Hủy</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={props.isDisconnecting}
                onClick={props.onDisconnect}
              >
                {props.isDisconnecting ? "Đang ngắt..." : "Xác nhận ngắt"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}

/**
 * Bing Webmaster connection. The API key is entered here per project (stored
 * encrypted in the database with BETTER_AUTH_SECRET), not as a server env var.
 */
export function BingWebmasterCard({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const queryKey = ["free-sources-status", projectId];
  const statusQuery = useQuery({
    queryKey,
    queryFn: async (): Promise<FreeSourcesStatus> =>
      getFreeSourcesStatusFn({ data: { projectId } }),
  });

  const [apiKey, setApiKey] = useState("");
  const [sites, setSites] = useState<{ url: string }[] | null>(null);
  const [selectedSite, setSelectedSite] = useState("");
  const [manualSite, setManualSite] = useState("");
  // Bing limits the server's shared egress IP (ThrottleIP): verification is
  // blocked, so offer saving without the check.
  const [ipBlocked, setIpBlocked] = useState(false);

  const invalidateAll = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      queryClient.invalidateQueries({ queryKey: ["source-health", projectId] }),
      queryClient.invalidateQueries({
        queryKey: ["bing-site-details", projectId],
      }),
    ]);

  const listSites = useMutation({
    mutationFn: () =>
      listBingWebmasterSitesFn({ data: { projectId, apiKey: apiKey.trim() } }),
    onSuccess: (result: { url: string }[]) => {
      setSites(result);
      setSelectedSite(result[0]?.url ?? "");
      if (result.length === 0) toast.error(t("freeSources.noVerifiedSites"));
    },
    onError: (error: Error) => {
      setIpBlocked(getErrorCode(error) === "BING_IP_THROTTLED");
      toast.error(getStandardErrorMessage(error));
    },
  });

  const saveBing = useMutation({
    mutationFn: () =>
      saveBingWebmasterConnectionFn({
        data: { projectId, apiKey: apiKey.trim(), siteUrl: selectedSite },
      }),
    onSuccess: (result: { siteUrl: string }) => {
      setApiKey("");
      setSites(null);
      setSelectedSite("");
      toast.success(
        t("freeSources.bingConnectedToast", { url: result.siteUrl }),
      );
      void invalidateAll();
    },
    onError: (error: Error) => toast.error(getStandardErrorMessage(error)),
  });

  const saveManual = useMutation({
    mutationFn: (skipVerification: boolean) =>
      saveBingWebmasterConnectionFn({
        data: {
          projectId,
          apiKey: apiKey.trim(),
          siteUrl: manualSite.trim(),
          manual: true,
          skipVerification,
        },
      }),
    onSuccess: (result: { siteUrl: string; verified: boolean }) => {
      setApiKey("");
      setSites(null);
      setSelectedSite("");
      setManualSite("");
      setIpBlocked(false);
      toast.success(
        t(
          result.verified
            ? "freeSources.bingConnectedToast"
            : "freeSources.bingConnectedUnverifiedToast",
          { url: result.siteUrl },
        ),
      );
      void invalidateAll();
    },
    onError: (error: Error) => {
      setIpBlocked(getErrorCode(error) === "BING_IP_THROTTLED");
      toast.error(getStandardErrorMessage(error));
    },
  });

  const syncBing = useMutation({
    mutationFn: () => refreshOwnedSiteSourcesFn({ data: { projectId } }),
    onSuccess: () => {
      toast.success("Đã đồng bộ dữ liệu Bing Webmaster.");
      void invalidateAll();
    },
    onError: (error: Error) => toast.error(getStandardErrorMessage(error)),
  });

  const disconnectBing = useMutation({
    mutationFn: () => disconnectBingWebmasterFn({ data: { projectId } }),
    onSuccess: () => {
      toast.success(t("freeSources.bingDisconnectedToast"));
      void invalidateAll();
    },
    onError: (error: Error) => toast.error(getStandardErrorMessage(error)),
  });

  const status = statusQuery.data;
  const bingSnapshot = status?.snapshots.find((row) => row.source === "bing");

  const statusBadge = !status ? null : status.bing.connected ? (
    <Badge variant="success" className="gap-1.5">
      <span className="relative flex size-2" aria-hidden="true">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
      </span>
      Đã kết nối
    </Badge>
  ) : (
    <Badge variant="outline">Chưa kết nối</Badge>
  );

  return (
    <CardShell
      title={t("bing.cardTitle")}
      icon={<BingBrandIcon />}
      action={statusBadge}
    >
      {statusQuery.isError ? (
        <QueryError
          error={statusQuery.error}
          fallback={t("freeSources.couldNotLoad")}
          onRetry={() => void statusQuery.refetch()}
          isRetrying={statusQuery.isFetching}
          variant="inline"
        />
      ) : !status ? (
        <BingCardSkeleton />
      ) : (
        <div className="space-y-4 text-sm">
          <p className="text-muted-foreground">{t("bing.intro")}</p>

          {status.bing.connected ? (
            <div className="space-y-4 animate-in fade-in-0 slide-in-from-bottom-1 duration-200">
              <BingConnectedBanner
                siteUrl={status.bing.siteUrl ?? ""}
                snapshotMessage={bingSnapshot?.message ?? null}
                isSyncing={syncBing.isPending}
                isDisconnecting={disconnectBing.isPending}
                onSync={() => syncBing.mutate()}
                onDisconnect={() => disconnectBing.mutate()}
              />
              <BingDetailPanel projectId={projectId} />
            </div>
          ) : (
            <BingWebmasterOnboarding
              canStoreKey={status.bing.canStoreKey}
              apiKey={apiKey}
              onApiKeyChange={(next) => {
                setApiKey(next);
                setSites(null);
              }}
              sites={sites}
              selectedSite={selectedSite}
              onSelectSite={setSelectedSite}
              manualSite={manualSite}
              onManualSiteChange={setManualSite}
              ipBlocked={ipBlocked}
              isListingSites={listSites.isPending}
              isSavingSite={saveBing.isPending}
              isSavingManual={saveManual.isPending}
              onListSites={() => listSites.mutate()}
              onSaveSite={() => saveBing.mutate()}
              onSaveManual={(skip) => saveManual.mutate(skip)}
            />
          )}
        </div>
      )}
    </CardShell>
  );
}
