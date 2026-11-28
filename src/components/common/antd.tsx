"use client";

/**
 * Ant Design sub-components for use inside Server Components.
 *
 * `<Typography.Text>` does not work there: the server only holds a client
 * reference to `Typography`, so `.Text` is undefined. Re-exporting each one from
 * a client module gives it a client reference of its own.
 */
import { Typography } from "antd";

export const { Text, Title, Paragraph } = Typography;
