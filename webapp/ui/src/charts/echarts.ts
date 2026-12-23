/* ECharts, only the parts used, in a file of its own so it is downloaded
   when a chart is first opened. */
import * as echarts from 'echarts/core';
import { BarChart, PieChart, ScatterChart, CustomChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, GraphicComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
echarts.use([BarChart, PieChart, ScatterChart, CustomChart, GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, GraphicComponent, SVGRenderer]);
export { echarts };
