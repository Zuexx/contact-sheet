use crate::commands::greet;

#[test]
fn greet_by_name() {
    assert_eq!(greet("小明").unwrap(), "你好，小明！");
}

#[test]
fn greet_trims_whitespace() {
    assert_eq!(greet("  Ann ").unwrap(), "你好，Ann！");
}

#[test]
fn greet_rejects_empty_name() {
    assert_eq!(greet("   ").unwrap_err(), "請輸入名字");
    assert_eq!(greet("").unwrap_err(), "請輸入名字");
}
