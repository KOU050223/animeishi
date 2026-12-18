import type { ReactNode, RefObject } from "react";
import type { ViewInstance } from "react-native";

export type PresentTierShareOptions = (input: {
  dialogTitle: string;
  urlLabel: string;
  imageLabel: string;
  cancelLabel: string;
  onShareUrl: () => void;
  onShareImage: () => void;
}) => void;

export type ShareTierListUrl = (
  url: string,
) => Promise<"shared" | "copied" | "blocked">;

export type CopyTierListUrl = (url: string) => Promise<void>;

export type UseTierUrlShare = (input?: {
  tweetText?: string;
  generateImageFile?: () => Promise<File>;
}) => {
  beginShare: () => void;
  cancelShare: () => void;
  shareUrl: ShareTierListUrl;
  urlShareElement: ReactNode;
};

export type ShareTierListImage = (
  target: RefObject<ViewInstance | null>,
  options: {
    dialogTitle: string;
    backgroundColor: string;
    fontEmbedCSS?: string | undefined;
  },
) => Promise<void>;

export type CaptureTierListImageFile = (
  target: RefObject<ViewInstance | null>,
  options: {
    title: string;
    backgroundColor: string;
    pixelRatio?: number;
    fontEmbedCSS?: string | undefined;
  },
) => Promise<File>;
