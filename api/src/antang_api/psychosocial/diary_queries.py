"""Choose non-personal topics for optional reference prefetch only."""


def diary_queries(text: str) -> tuple[str, ...]:
    """只挑相关的通用预取主题。不是分诊器，未命中仍可走常规医学检索。"""
    # 明确紧急表述不等待预取。常规工具始终可用。
    if any(k in text for k in ("叫不醒", "没反应", "正在抽搐", "现在昏迷", "现在意识不清")):
        return ()
    topics = []
    if any(k in text for k in ("昏迷", "昏倒", "晕倒", "叫不醒", "吞咽", "喂", "意识不清", "抽搐")):
        topics.append("低血糖 不能吞咽 意识障碍 急救")
    if any(k in text for k in ("夜", "晚", "睡", "床头", "凌晨")) and any(
        k in text for k in ("血糖", "低了", "怕低", "多吃", "加餐", "备糖", "吃了很多")
    ):
        topics.append("夜间低血糖 预防 个体化 饮食 加餐")
    return tuple(topics)
