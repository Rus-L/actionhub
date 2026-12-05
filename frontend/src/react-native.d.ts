import type { ComponentType, ReactNode } from "react";

type Style = object | undefined;

type PressEvent = {
  currentTarget: EventTarget | null;
  nativeEvent: {
    locationY?: number;
    clientX?: number;
    clientY?: number;
    pageX?: number;
    pageY?: number;
  };
};

type PressableProps = {
  style?: Style;
  onPress?: (event: PressEvent) => void;
  disabled?: boolean;
  accessibilityRole?: "button" | "link";
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean };
  children?: ReactNode;
};

type LayoutEvent = { nativeEvent: { layout: { width: number; height: number } } };

export const View: ComponentType<{ style?: Style; children?: ReactNode; onLayout?: (event: LayoutEvent) => void }>;
export const Text: ComponentType<{ style?: Style; children?: ReactNode; numberOfLines?: number }>;
export const TextInput: ComponentType<{
  style?: Style;
  value?: string;
  onChangeText?: (value: string) => void;
  secureTextEntry?: boolean;
  accessibilityLabel?: string;
  autoCapitalize?: "none" | "sentences";
  multiline?: boolean;
}>;
export const Pressable: ComponentType<PressableProps>;
export const ScrollView: ComponentType<{
  style?: Style;
  children?: ReactNode;
  onLayout?: (event: LayoutEvent) => void;
  onScroll?: (event: { nativeEvent: { contentOffset: { y: number } } }) => void;
  scrollEventThrottle?: number;
  ref?: { current: { scrollTo: (options: { y: number; animated?: boolean }) => void } | null };
}>;
export function useWindowDimensions(): { width: number; height: number };
export const StyleSheet: {
  create: <T extends Record<string, object>>(styles: T) => T;
};
export const AppRegistry: {
  registerComponent: (name: string, component: () => ComponentType) => void;
  runApplication: (name: string, options: { rootTag: HTMLElement }) => void;
};
