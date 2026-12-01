// The app kit, `@imp/app`: what an app's screen imports beside React, and what the shell's own screens are built from.
// sdk/kit.ts declares it for the imp; the `satisfies` below fails the type check when the two part.
import type * as Declared from "../../../sdk/kit.ts";
import {
  Button,
  Checkbox,
  FieldRow,
  IconButton,
  Link,
  Segmented,
  Select,
  Switch,
  Tabs,
  TextArea,
  TextField,
} from "./controls.tsx";
import {
  Badge,
  Card,
  Field,
  Grid,
  Header,
  Menu,
  Sheet,
  Stat,
  Stats,
  Table,
  Timeline,
} from "./blocks.tsx";
import { BarChart, Heatmap, LineChart, Sparkline } from "./charts.tsx";
import { openLink, useRead, useReadError, useWrite } from "./data.tsx";
import { Icon } from "./icon.tsx";
import {
  Callout,
  Confirm,
  Divider,
  Empty,
  ListRow,
  Mark,
  Page,
  Progress,
  Row,
  Section,
  Stack,
} from "./layout.tsx";
import { Headline, Text } from "./text.tsx";
import { plural, useToday, when } from "./words.ts";

export {
  Button,
  Checkbox,
  FieldRow,
  IconButton,
  Link,
  Segmented,
  Select,
  Switch,
  Tabs,
  TextArea,
  TextField,
} from "./controls.tsx";

export {
  Badge,
  Card,
  Field,
  Grid,
  Header,
  Menu,
  Sheet,
  Stat,
  Stats,
  Table,
  Timeline,
} from "./blocks.tsx";

export { BarChart, Heatmap, LineChart, Sparkline } from "./charts.tsx";

export { openLink, useRead, useReadError, useWrite } from "./data.tsx";

export { Icon } from "./icon.tsx";

export {
  Callout,
  Confirm,
  Divider,
  Empty,
  ListRow,
  Mark,
  Page,
  Progress,
  Row,
  Section,
  Stack,
} from "./layout.tsx";

export { Headline, Text } from "./text.tsx";

export { plural, useToday, when } from "./words.ts";

/** Everything an app's screen may import from `@imp/app`, as the frame's runtime hands it over. */
export const kit = {
  Badge,
  BarChart,
  Button,
  Card,
  Field,
  Grid,
  Header,
  Heatmap,
  LineChart,
  Menu,
  Sheet,
  Sparkline,
  Stat,
  Stats,
  Table,
  Timeline,
  Callout,
  Checkbox,
  Confirm,
  Divider,
  Empty,
  FieldRow,
  Headline,
  Icon,
  IconButton,
  Link,
  ListRow,
  Mark,
  Page,
  Progress,
  Row,
  Section,
  Segmented,
  Select,
  Stack,
  Switch,
  Tabs,
  Text,
  TextArea,
  TextField,
  openLink,
  plural,
  useRead,
  useReadError,
  useToday,
  useWrite,
  when,
} satisfies typeof Declared;
