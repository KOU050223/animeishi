export type TierRow = {
  key: string;
  label: string;
  color: string;
};

export type TierAssignment = Map<number, string>;

export type TierItem = {
  id: number;
  title: string;
  imageUrl?: string | null;
};
