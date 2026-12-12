import type { ReactNode } from "react";
import {
  Tab,
  TabList,
  TabPanel,
  Tabs as AriaTabs,
  type TabsProps as AriaTabsProps,
} from "react-aria-components";
import "./components.css";

export interface TabItem {
  id: string;
  label: string;
  content: ReactNode;
}

export interface TabsProps extends Omit<AriaTabsProps, "children"> {
  "aria-label": string;
  items: TabItem[];
}

/** Side-panel switching between S-02..S-05. Keyboard: arrow keys move, panel follows focus. */
export function Tabs({ items, ...props }: TabsProps) {
  return (
    <AriaTabs {...props} className="am-tabs">
      <TabList aria-label={props["aria-label"]} className="am-tabs__list">
        {items.map((item) => (
          <Tab key={item.id} id={item.id} className="am-tabs__tab">
            {item.label}
          </Tab>
        ))}
      </TabList>
      {items.map((item) => (
        <TabPanel key={item.id} id={item.id} className="am-tabs__panel">
          {item.content}
        </TabPanel>
      ))}
    </AriaTabs>
  );
}
