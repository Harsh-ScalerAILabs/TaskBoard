"""Which team a person belongs in, judged by the tasks their teammates share."""

import re


def task_list(value: str) -> list[str]:
    """Distinct tasks in a cell, split on "/", "+" and new lines. Leave and "-" are not tasks."""
    tasks: list[str] = []
    for part in re.split(r"[/\n+]", value):
        task = part.strip()
        if task and task != "-" and task.lower() != "leave" and task not in tasks:
            tasks.append(task)
    return tasks


def destination(members: list[dict], assignments: dict, member: dict, date: str, value: str):
    """The team whose people share most of these tasks that day, within the same category.

    Ties and no matches keep the person where they are.
    """
    tasks = [task.lower() for task in task_list(value)]
    if not tasks:
        return member["teamId"]
    votes: dict = {}
    for peer in members:
        if peer["id"] == member["id"] or peer["section"] != member["section"]:
            continue
        peer_tasks = task_list(assignments.get(f"{peer['id']}:{date}") or "")
        if any(task.lower() in tasks for task in peer_tasks):
            votes[peer["teamId"]] = votes.get(peer["teamId"], 0) + 1
    ranked = sorted(votes.items(), key=lambda vote: (-vote[1], vote[0]))
    if not ranked or (len(ranked) > 1 and ranked[0][1] == ranked[1][1]):
        return member["teamId"]
    return ranked[0][0]
