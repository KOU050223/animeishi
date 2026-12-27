import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { PublicSettingsSection } from "./PublicSettingsSection";
import type { PublicSettingItem } from "./PublicSettingsSection";

const basicItem: PublicSettingItem = {
  key: "basic",
  label: "基本情報",
  description: "名前・アイコン・自己紹介・好きなジャンル",
  choices: ["public", "friends"],
  value: "public",
};

const watchItem: PublicSettingItem = {
  key: "watchHistory",
  label: "視聴履歴",
  description: "いま見ている作品と視聴数",
  choices: ["public", "friends", "private"],
  value: "friends",
};

it("一覧の各行をラベル・説明文つきで表示する", async () => {
  await render(
    <PublicSettingsSection
      items={[basicItem]}
      disabled={false}
      onChange={jest.fn()}
    />,
  );

  expect(screen.getByText("公開設定")).toBeTruthy();
  expect(screen.getByText("基本情報")).toBeTruthy();
  expect(
    screen.getByText("名前・アイコン・自己紹介・好きなジャンル"),
  ).toBeTruthy();
});

it("行ごとに選べる公開範囲だけを出す（基本情報に非公開はない）", async () => {
  await render(
    <PublicSettingsSection
      items={[basicItem, watchItem]}
      disabled={false}
      onChange={jest.fn()}
    />,
  );

  expect(screen.getByTestId("visibility-basic-friends")).toBeTruthy();
  expect(screen.queryByTestId("visibility-basic-private")).toBeNull();
  expect(screen.getByTestId("visibility-watchHistory-private")).toBeTruthy();
});

it("選んだ公開範囲を行のキーと一緒に渡す。今と同じ値を選んでも呼ばない", async () => {
  const onChange = jest.fn();
  await render(
    <PublicSettingsSection
      items={[watchItem]}
      disabled={false}
      onChange={onChange}
    />,
  );

  await fireEvent.press(screen.getByTestId("visibility-watchHistory-private"));
  expect(onChange).toHaveBeenCalledWith("watchHistory", "private");

  onChange.mockClear();
  await fireEvent.press(screen.getByTestId("visibility-watchHistory-friends"));
  expect(onChange).not.toHaveBeenCalled();
});

it("保存中は選び直せない", async () => {
  const onChange = jest.fn();
  await render(
    <PublicSettingsSection items={[watchItem]} disabled onChange={onChange} />,
  );

  await fireEvent.press(screen.getByTestId("visibility-watchHistory-public"));
  expect(onChange).not.toHaveBeenCalled();
});

it("SNS リンクの行は公開内訳を表示し編集画面へ進める", async () => {
  const onOpen = jest.fn();
  await render(
    <PublicSettingsSection
      items={[
        basicItem,
        {
          key: "social-links",
          label: "SNS リンク",
          description: "全体公開 1・交換した相手だけ 2・非公開 1",
          onPress: onOpen,
        },
      ]}
      disabled={false}
      onChange={jest.fn()}
    />,
  );
  expect(
    screen.getByText("全体公開 1・交換した相手だけ 2・非公開 1"),
  ).toBeTruthy();
  await fireEvent.press(screen.getByTestId("visibility-social-links"));
  expect(onOpen).toHaveBeenCalledTimes(1);
});
