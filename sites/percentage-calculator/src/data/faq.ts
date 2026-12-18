export const faqByLocale: Record<string, Array<{ question: string; answer: string }>> = {
  "en": [
    {
      "question": "How do I calculate a percentage of a number?",
      "answer": "Divide the percentage by 100 and multiply by the number. For 15% of 200: 15 ÷ 100 = 0.15, then 0.15 × 200 = 30. The first calculator on this page does that step for you."
    },
    {
      "question": "What is the difference between percent and percentage points?",
      "answer": "Percent describes a relative change from a base. Percentage points are the simple difference between two percentages. Moving from 10% to 12% is up 2 percentage points and a 20% relative increase."
    },
    {
      "question": "Why does the calculator say the answer is undefined?",
      "answer": "A percentage of zero has no defined value. If the whole is zero in “X is what percent of Y?”, or the starting value is zero in a percentage change, there is no meaningful base to divide by. Use a difference in absolute units instead."
    },
    {
      "question": "Does this percentage calculator work offline or send data anywhere?",
      "answer": "The calculation runs in your browser with JavaScript. Your inputs are not transmitted to us and the site does not use analytics or advertising scripts. The page loads no third-party resources."
    }
  ],
  "zh-CN": [
    {
      "question": "怎样计算一个数的百分之几？",
      "answer": "把百分比除以 100，再乘以那个数。以 200 的 15% 为例：15 ÷ 100 = 0.15，再乘以 200 得到 30。本页第一个计算器会自动完成这一步。"
    },
    {
      "question": "百分比和百分点有什么区别？",
      "answer": "百分比描述相对于某个基数的变化；百分点是两个百分比之间的简单差值。从 10% 到 12% 是上升 2 个百分点，同时也是 20% 的相对增长。"
    },
    {
      "question": "为什么计算器显示“没有结果”？",
      "answer": "除以零没有定义。在“X 占 Y 的百分之几”中如果整体为零，或者在“百分比变化”中起始值为零，就没有可以相除的基数。这时应该改用绝对数值来描述差异。"
    },
    {
      "question": "这个百分比计算器能离线使用吗？会上传数据吗？",
      "answer": "计算在浏览器中用 JavaScript 完成。你输入的数字不会被发送给我们，本站也不使用统计或广告脚本，页面不加载任何第三方资源。"
    }
  ]
};
